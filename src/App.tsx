import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Fingerprint, Shield, Search, AlertCircle, CheckCircle2, 
  Info, RefreshCcw, Activity, Database, Trash2, Save, 
  LogIn, LogOut, User, Loader2 
} from 'lucide-react';
import { FingerprintUploader } from './components/FingerprintUploader';
import { FingerprintImage, FingerprintAnalysis, StoredFingerprint } from './types';
import { compareFingerprints, fileToBase64 } from './services/gemini';
import { compressImage } from './services/image';
import { auth, db } from './firebase';
import { 
  signInWithPopup, GoogleAuthProvider, signOut, onAuthStateChanged, User as FirebaseUser 
} from 'firebase/auth';
import { 
  collection, addDoc, query, where, onSnapshot, deleteDoc, doc, serverTimestamp, getDocFromServer 
} from 'firebase/firestore';

// Error Handling Spec
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: any;
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export default function App() {
  return (
    <AppContent />
  );
}

function AppContent() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [view, setView] = useState<'compare' | 'vault'>('compare');
  
  const [image1, setImage1] = useState<FingerprintImage | null>(null);
  const [image2, setImage2] = useState<FingerprintImage | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<FingerprintAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [vault, setVault] = useState<StoredFingerprint[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isVaultLoading, setIsVaultLoading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [selectedVaultIds, setSelectedVaultIds] = useState<string[]>([]);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Vault Listener
  useEffect(() => {
    if (!user || !isAuthReady) return;

    setIsVaultLoading(true);
    const q = query(collection(db, 'fingerprints'), where('ownerId', '==', user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const records = snapshot.docs.map(doc => ({
        ...doc.data(),
        id: doc.id
      })) as StoredFingerprint[];
      setVault(records);
      setIsVaultLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'fingerprints');
      setIsVaultLoading(false);
    });

    return () => unsubscribe();
  }, [user, isAuthReady]);

  // Connection Test
  useEffect(() => {
    const testConnection = async () => {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if(error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Please check your Firebase configuration.");
        }
      }
    };
    testConnection();
  }, []);

  const login = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (err) {
      setError('Login failed. Please try again.');
    }
  };

  const logout = () => signOut(auth);

  const handleUpload = (file: File, slot: 1 | 2) => {
    const img: FingerprintImage = {
      id: Math.random().toString(36).substr(2, 9),
      url: URL.createObjectURL(file),
      file
    };
    if (slot === 1) setImage1(img);
    else setImage2(img);
    setResult(null);
    setError(null);
  };

  const handleCapture = (base64: string, slot: 1 | 2) => {
    const img: FingerprintImage = {
      id: Math.random().toString(36).substr(2, 9),
      url: `data:image/jpeg;base64,${base64}`,
      base64
    };
    if (slot === 1) setImage1(img);
    else setImage2(img);
    setResult(null);
    setError(null);
  };

  const runAnalysis = async () => {
    if (!image1 || !image2) return;

    setIsAnalyzing(true);
    setError(null);
    try {
      const b1 = image1.base64 || await fileToBase64(image1.file!);
      const b2 = image2.base64 || await fileToBase64(image2.file!);
      const analysis = await compareFingerprints(b1, b2);
      setResult(analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An unknown error occurred');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const saveToVault = async (img: FingerprintImage, label: string) => {
    if (!user) return;
    setIsSaving(true);
    setError(null);
    try {
      let base64: string;
      
      if (img.file) {
        // Compress image to stay under Firestore 1MB limit
        base64 = await compressImage(img.file, 1024, 0.6);
      } else if (img.base64) {
        base64 = img.base64;
      } else {
        throw new Error('No image data available to save');
      }
      
      // Check size (1MB = 1,048,576 bytes)
      // Base64 string size is roughly 4/3 of the original binary size
      if (base64.length > 1000000) {
        throw new Error('Image is too large even after compression. Please use a smaller file.');
      }

      await addDoc(collection(db, 'fingerprints'), {
        label,
        imageData: base64,
        ownerId: user.uid,
        createdAt: new Date().toISOString(),
        id: Math.random().toString(36).substr(2, 9)
      });
    } catch (err) {
      if (err instanceof Error && err.message.includes('too large')) {
        setError(err.message);
      } else {
        handleFirestoreError(err, OperationType.CREATE, 'fingerprints');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const deleteFromVault = async (id: string) => {
    setIsDeleting(true);
    try {
      await deleteDoc(doc(db, 'fingerprints', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `fingerprints/${id}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const reset = () => {
    setImage1(null);
    setImage2(null);
    setResult(null);
    setError(null);
    setSelectedVaultIds([]);
  };

  const toggleVaultSelection = (id: string) => {
    setSelectedVaultIds(prev => {
      if (prev.includes(id)) {
        return prev.filter(i => i !== id);
      }
      if (prev.length >= 2) {
        return [prev[1], id];
      }
      return [...prev, id];
    });
  };

  const compareSelectedFromVault = () => {
    if (selectedVaultIds.length !== 2) return;
    
    const record1 = vault.find(r => r.id === selectedVaultIds[0]);
    const record2 = vault.find(r => r.id === selectedVaultIds[1]);
    
    if (!record1 || !record2) return;

    setImage1({
      id: record1.id,
      url: `data:image/png;base64,${record1.imageData}`,
      base64: record1.imageData
    });
    
    setImage2({
      id: record2.id,
      url: `data:image/png;base64,${record2.imageData}`,
      base64: record2.imageData
    });

    setResult(null);
    setError(null);
    setView('compare');
    
    // Small delay to allow view transition before starting analysis
    setTimeout(() => {
      runAnalysis();
    }, 300);
  };

  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-[#0c0c0c] flex items-center justify-center">
        <Loader2 className="text-emerald-500 animate-spin" size={48} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0c0c0c] text-zinc-100 selection:bg-emerald-500/30">
      {/* Header */}
      <header className="border-b border-zinc-800 bg-black/50 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-emerald-500 rounded flex items-center justify-center text-black">
              <Fingerprint size={20} />
            </div>
            <div>
              <h1 className="text-sm font-mono font-bold tracking-widest uppercase">Dactylos</h1>
              <p className="text-[10px] text-zinc-500 uppercase tracking-tighter">Biometric Analysis System v2.4</p>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-8">
            <button 
              onClick={() => setView('compare')}
              className={`text-[10px] font-mono uppercase tracking-widest transition-colors ${view === 'compare' ? 'text-emerald-500' : 'text-zinc-500 hover:text-zinc-300'}`}
            >
              Analysis
            </button>
            <button 
              onClick={() => setView('vault')}
              className={`text-[10px] font-mono uppercase tracking-widest transition-colors ${view === 'vault' ? 'text-emerald-500' : 'text-zinc-500 hover:text-zinc-300'}`}
            >
              Vault
            </button>
          </nav>

          <div className="flex items-center gap-4">
            {user ? (
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-zinc-800 flex items-center justify-center overflow-hidden border border-zinc-700">
                    {user.photoURL ? (
                      <img src={user.photoURL} alt="User" referrerPolicy="no-referrer" />
                    ) : (
                      <User size={14} className="text-zinc-500" />
                    )}
                  </div>
                  <span className="text-[10px] font-mono text-zinc-400 hidden sm:block">{user.displayName || user.email}</span>
                </div>
                <button onClick={logout} className="text-zinc-500 hover:text-red-400 transition-colors">
                  <LogOut size={18} />
                </button>
              </div>
            ) : (
              <button 
                onClick={login}
                className="flex items-center gap-2 px-4 py-2 bg-zinc-900 border border-zinc-800 rounded text-[10px] font-mono uppercase tracking-widest hover:bg-zinc-800 transition-colors"
              >
                <LogIn size={14} />
                Access System
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-12">
        <AnimatePresence mode="wait">
          {view === 'compare' ? (
            <motion.div 
              key="compare"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-12"
            >
              {/* Left Column: Input */}
              <div className="lg:col-span-5 space-y-8">
                <section>
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono text-zinc-600">01</span>
                      <h2 className="text-xs font-mono uppercase tracking-widest text-zinc-400">Input Samples</h2>
                    </div>
                    <button 
                      onClick={reset}
                      className="text-[10px] font-mono text-zinc-600 hover:text-zinc-400 uppercase tracking-widest flex items-center gap-1"
                    >
                      <RefreshCcw size={10} /> Clear
                    </button>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <FingerprintUploader 
                        image={image1} 
                        onUpload={(f) => handleUpload(f, 1)} 
                        onCapture={(b) => handleCapture(b, 1)}
                        onClear={() => setImage1(null)}
                        label="Sample Alpha"
                      />
                      {image1 && user && (
                        <button 
                          onClick={() => saveToVault(image1, 'Sample Alpha')}
                          disabled={isSaving}
                          className="w-full py-2 bg-zinc-900 border border-zinc-800 rounded text-[9px] font-mono uppercase tracking-widest text-zinc-500 hover:text-emerald-500 hover:border-emerald-500/30 transition-all flex items-center justify-center gap-2"
                        >
                          <Save size={12} /> Save to Vault
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      <FingerprintUploader 
                        image={image2} 
                        onUpload={(f) => handleUpload(f, 2)} 
                        onCapture={(b) => handleCapture(b, 2)}
                        onClear={() => setImage2(null)}
                        label="Sample Beta"
                      />
                      {image2 && user && (
                        <button 
                          onClick={() => saveToVault(image2, 'Sample Beta')}
                          disabled={isSaving}
                          className="w-full py-2 bg-zinc-900 border border-zinc-800 rounded text-[9px] font-mono uppercase tracking-widest text-zinc-500 hover:text-emerald-500 hover:border-emerald-500/30 transition-all flex items-center justify-center gap-2"
                        >
                          <Save size={12} /> Save to Vault
                        </button>
                      )}
                    </div>
                  </div>
                </section>

                <section>
                  <button
                    disabled={!image1 || !image2 || isAnalyzing}
                    onClick={runAnalysis}
                    className={`
                      w-full py-4 rounded-lg font-mono text-xs uppercase tracking-[0.2em] transition-all flex items-center justify-center gap-3
                      ${!image1 || !image2 
                        ? 'bg-zinc-900 text-zinc-700 cursor-not-allowed border border-zinc-800' 
                        : 'bg-emerald-500 text-black hover:bg-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.2)]'}
                    `}
                  >
                    {isAnalyzing ? (
                      <>
                        <motion.div
                          animate={{ rotate: 360 }}
                          transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                        >
                          <RefreshCcw size={16} />
                        </motion.div>
                        Processing...
                      </>
                    ) : (
                      <>
                        <Search size={16} />
                        Execute Comparison
                      </>
                    )}
                  </button>
                </section>

                {error && (
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="p-4 bg-red-500/10 border border-red-500/20 rounded-lg flex gap-3 text-red-400"
                  >
                    <AlertCircle size={20} className="shrink-0" />
                    <p className="text-xs font-mono uppercase leading-relaxed">{error}</p>
                  </motion.div>
                )}
              </div>

              {/* Right Column: Results */}
              <div className="lg:col-span-7">
                <div className="flex items-center gap-2 mb-6">
                  <span className="text-[10px] font-mono text-zinc-600">02</span>
                  <h2 className="text-xs font-mono uppercase tracking-widest text-zinc-400">Analysis Output</h2>
                </div>

                <div className="min-h-[400px] border border-zinc-800 rounded-xl bg-zinc-900/30 relative overflow-hidden flex flex-col">
                  <AnimatePresence mode="wait">
                    {isAnalyzing ? (
                      <motion.div 
                        key="analyzing"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="absolute inset-0 flex flex-col items-center justify-center p-12 text-center"
                      >
                        <div className="relative w-48 h-48 mb-8">
                          <div className="absolute inset-0 border-2 border-emerald-500/20 rounded-full animate-pulse" />
                          <div className="absolute inset-4 border border-emerald-500/40 rounded-full animate-ping" />
                          <div className="absolute inset-0 flex items-center justify-center text-emerald-500">
                            <Fingerprint size={64} />
                          </div>
                          <div className="scanline" />
                        </div>
                        <h3 className="text-sm font-mono uppercase tracking-widest mb-2">Scanning Minutiae</h3>
                        <p className="text-[10px] text-zinc-500 font-mono uppercase">Comparing ridge patterns and core structures...</p>
                      </motion.div>
                    ) : result ? (
                      <motion.div 
                        key="result"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="p-8 space-y-8"
                      >
                        {/* Score Header */}
                        <div className="flex items-end justify-between border-b border-zinc-800 pb-8">
                          <div>
                            <div className="flex items-center gap-2 mb-2">
                              {result.matchStatus === 'Match' ? (
                                <CheckCircle2 className="text-emerald-500" size={16} />
                              ) : (
                                <AlertCircle className="text-zinc-500" size={16} />
                              )}
                              <span className="text-[10px] font-mono uppercase text-zinc-500">Status</span>
                            </div>
                            <h3 className={`text-4xl font-mono font-bold uppercase tracking-tighter ${result.matchStatus === 'Match' ? 'text-emerald-500' : 'text-zinc-100'}`}>
                              {result.matchStatus}
                            </h3>
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] font-mono uppercase text-zinc-500 block mb-1">Similarity Score</span>
                            <div className="text-5xl font-mono font-bold tracking-tighter text-emerald-500">
                              {result.similarityScore}%
                            </div>
                          </div>
                        </div>

                        {/* Features Grid */}
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                          {[
                            { label: 'Loops', value: result.features.loops },
                            { label: 'Whorls', value: result.features.whorls },
                            { label: 'Arches', value: result.features.arches },
                            { label: 'Minutiae', value: result.features.minutiaeCount },
                          ].map((stat) => (
                            <div key={stat.label} className="p-4 bg-zinc-900/50 border border-zinc-800 rounded-lg">
                              <span className="text-[10px] font-mono uppercase text-zinc-500 block mb-1">{stat.label}</span>
                              <span className="text-xl font-mono font-bold">{stat.value}</span>
                            </div>
                          ))}
                        </div>

                        {/* Details */}
                        <div className="space-y-6">
                          <div>
                            <h4 className="text-[10px] font-mono uppercase text-zinc-500 mb-3 flex items-center gap-2">
                              <Info size={12} />
                              Technical Comparison
                            </h4>
                            <p className="text-xs font-mono leading-relaxed text-zinc-400 bg-black/30 p-4 rounded border border-zinc-800/50">
                              {result.comparisonDetails}
                            </p>
                          </div>

                          <div>
                            <h4 className="text-[10px] font-mono uppercase text-zinc-500 mb-3 flex items-center gap-2">
                              <Shield size={12} />
                              Recommendations
                            </h4>
                            <ul className="space-y-2">
                              {result.recommendations.map((rec, i) => (
                                <li key={i} className="text-[10px] font-mono uppercase text-zinc-500 flex gap-2">
                                  <span className="text-emerald-500">»</span>
                                  {rec}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </motion.div>
                    ) : (
                      <div className="absolute inset-0 flex flex-col items-center justify-center p-12 text-center opacity-30">
                        <Fingerprint size={80} className="mb-6" />
                        <p className="text-xs font-mono uppercase tracking-widest">Awaiting Input Samples</p>
                      </div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div 
              key="vault"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-8"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Database className="text-emerald-500" size={20} />
                  <h2 className="text-sm font-mono uppercase tracking-widest font-bold">Biometric Vault</h2>
                </div>
                <div className="flex items-center gap-6">
                  {(isSaving || isDeleting || isVaultLoading) && (
                    <div className="flex items-center gap-2 text-[10px] font-mono text-emerald-500 uppercase animate-pulse">
                      <Loader2 size={12} className="animate-spin" />
                      Syncing...
                    </div>
                  )}
                  {selectedVaultIds.length > 0 && (
                    <motion.button
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      onClick={compareSelectedFromVault}
                      disabled={selectedVaultIds.length !== 2}
                      className={`
                        px-4 py-2 rounded font-mono text-[10px] uppercase tracking-widest transition-all flex items-center gap-2
                        ${selectedVaultIds.length === 2 
                          ? 'bg-emerald-500 text-black hover:bg-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.3)]' 
                          : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'}
                      `}
                    >
                      <Search size={14} />
                      Compare Selected ({selectedVaultIds.length}/2)
                    </motion.button>
                  )}
                  <div className="text-[10px] font-mono text-zinc-500 uppercase">
                    {vault.length} Records Stored
                  </div>
                </div>
              </div>

              {!user ? (
                <div className="p-12 border border-dashed border-zinc-800 rounded-xl text-center">
                  <Shield size={48} className="mx-auto mb-4 text-zinc-700" />
                  <p className="text-xs font-mono uppercase text-zinc-500 mb-6">Authentication required to access vault</p>
                  <button 
                    onClick={login}
                    className="px-8 py-3 bg-emerald-500 text-black rounded font-mono text-[10px] uppercase tracking-widest hover:bg-emerald-400 transition-colors"
                  >
                    Login with Google
                  </button>
                </div>
              ) : vault.length === 0 ? (
                <div className="p-12 border border-dashed border-zinc-800 rounded-xl text-center">
                  <Database size={48} className="mx-auto mb-4 text-zinc-700" />
                  <p className="text-xs font-mono uppercase text-zinc-500">No records found in vault</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                  {isVaultLoading && vault.length === 0 ? (
                    <div className="col-span-full py-24 flex flex-col items-center justify-center text-zinc-600">
                      <Loader2 className="animate-spin mb-4" size={32} />
                      <p className="text-xs font-mono uppercase tracking-widest">Accessing Secure Database...</p>
                    </div>
                  ) : vault.length === 0 ? (
                    <div className="p-12 border border-dashed border-zinc-800 rounded-xl text-center col-span-full">
                      <Database size={48} className="mx-auto mb-4 text-zinc-700" />
                      <p className="text-xs font-mono uppercase text-zinc-500">No records found in vault</p>
                    </div>
                  ) : (
                    vault.map((record) => {
                    const isSelected = selectedVaultIds.includes(record.id);
                    const selectionIndex = selectedVaultIds.indexOf(record.id);
                    
                    return (
                      <motion.div 
                        layout
                        key={record.id}
                        onClick={() => toggleVaultSelection(record.id)}
                        className={`
                          group bg-zinc-900/50 border rounded-lg overflow-hidden transition-all cursor-pointer relative
                          ${isSelected ? 'border-emerald-500 ring-1 ring-emerald-500/50' : 'border-zinc-800 hover:border-zinc-700'}
                        `}
                      >
                        <div className="aspect-square bg-black p-4 relative">
                          <img 
                            src={`data:image/png;base64,${record.imageData}`} 
                            alt={record.label} 
                            className={`w-full h-full object-contain transition-opacity ${isSelected ? 'opacity-100' : 'opacity-50 group-hover:opacity-80'}`}
                            referrerPolicy="no-referrer"
                          />
                          
                          {/* Selection Badge */}
                          {isSelected && (
                            <div className="absolute top-2 left-2 w-6 h-6 bg-emerald-500 text-black rounded-full flex items-center justify-center text-[10px] font-bold font-mono shadow-lg">
                              {selectionIndex + 1}
                            </div>
                          )}

                          <div className="absolute top-2 right-2 flex gap-2">
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteFromVault(record.id);
                              }}
                              disabled={isDeleting}
                              className="p-2 bg-red-500/10 text-red-500 rounded hover:bg-red-500/20 transition-colors opacity-0 group-hover:opacity-100 disabled:cursor-not-allowed"
                            >
                              {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                            </button>
                          </div>
                        </div>
                        <div className="p-4 border-t border-zinc-800 bg-zinc-900/80">
                          <h3 className="text-[10px] font-mono uppercase font-bold text-zinc-300 mb-1 truncate">{record.label}</h3>
                          <div className="flex justify-between items-end">
                            <div>
                              <p className="text-[9px] font-mono text-zinc-600 uppercase">
                                ID: {record.id.substr(0, 8)}...
                              </p>
                              <p className="text-[9px] font-mono text-zinc-600 uppercase mt-1">
                                {new Date(record.createdAt).toLocaleDateString()}
                              </p>
                            </div>
                            <div className={`text-[9px] font-mono uppercase tracking-widest ${isSelected ? 'text-emerald-500' : 'text-zinc-700'}`}>
                              {isSelected ? 'Selected' : 'Select'}
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    );
                  }) )}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer */}
      <footer className="max-w-7xl mx-auto px-6 py-12 border-t border-zinc-900 mt-12">
        <div className="flex flex-col md:flex-row justify-between items-center gap-8">
          <div className="text-[10px] font-mono text-zinc-600 uppercase tracking-widest">
            © 2026 Dactylos Biometrics • Secure Analysis Protocol
          </div>
          <div className="flex gap-8">
            <div className="text-[10px] font-mono text-zinc-600 uppercase">
              <span className="text-zinc-400">Encryption:</span> AES-256
            </div>
            <div className="text-[10px] font-mono text-zinc-600 uppercase">
              <span className="text-zinc-400">Database:</span> Firestore
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
