import React, { useCallback, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { Upload, X, Fingerprint, Camera } from 'lucide-react';
import { FingerprintImage } from '../types';
import { CameraCapture } from './CameraCapture';

interface Props {
  image: FingerprintImage | null;
  onUpload: (file: File) => void;
  onCapture: (base64: string) => void;
  onClear: () => void;
  label: string;
}

export const FingerprintUploader: React.FC<Props> = ({ image, onUpload, onCapture, onClear, label }) => {
  const [showCamera, setShowCamera] = useState(false);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    if (acceptedFiles.length > 0) {
      onUpload(acceptedFiles[0]);
    }
  }, [onUpload]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/jpeg': [],
      'image/png': [],
      'image/webp': []
    },
    multiple: false
  } as any);

  if (image) {
    return (
      <div className="relative group aspect-square bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden">
        <img 
          src={image.url} 
          alt="Fingerprint" 
          className="w-full h-full object-contain p-4"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
          <button 
            onClick={onClear}
            className="p-2 bg-red-500/20 text-red-400 rounded-full hover:bg-red-500/40 transition-colors"
          >
            <X size={24} />
          </button>
        </div>
        <div className="absolute bottom-0 left-0 right-0 p-2 bg-black/80 text-[10px] uppercase tracking-widest text-zinc-500 font-mono text-center">
          {label}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="relative aspect-square">
        <div 
          {...getRootProps()} 
          className={`
            w-full h-full border-2 border-dashed rounded-lg flex flex-col items-center justify-center p-6 cursor-pointer transition-all
            ${isDragActive ? 'border-emerald-500 bg-emerald-500/5' : 'border-zinc-800 hover:border-zinc-700 bg-zinc-900/50'}
          `}
        >
          <input {...getInputProps()} />
          <div className="p-4 rounded-full bg-zinc-800 mb-4 text-zinc-500">
            <Fingerprint size={32} />
          </div>
          <p className="text-xs font-mono text-zinc-400 text-center uppercase tracking-tighter">
            {isDragActive ? 'Drop to scan' : `Upload ${label}`}
          </p>
          <p className="text-[10px] text-zinc-600 mt-2 uppercase">PNG, JPG up to 5MB</p>
        </div>
        
        <button
          onClick={(e) => {
            e.stopPropagation();
            setShowCamera(true);
          }}
          className="absolute bottom-4 right-4 p-3 bg-zinc-900 border border-zinc-800 rounded-full text-emerald-500 hover:bg-zinc-800 hover:border-emerald-500/30 transition-all shadow-lg"
          title="Capture with Camera"
        >
          <Camera size={18} />
        </button>
      </div>

      {showCamera && (
        <CameraCapture 
          onCapture={(base64) => {
            onCapture(base64);
            setShowCamera(false);
          }}
          onClose={() => setShowCamera(false)}
        />
      )}
    </>
  );
};
