import React, { useRef, useCallback, useState } from 'react';
import Webcam from 'react-webcam';
import { Camera, X, RefreshCw, Check } from 'lucide-react';

interface Props {
  onCapture: (base64: string) => void;
  onClose: () => void;
}

export const CameraCapture: React.FC<Props> = ({ onCapture, onClose }) => {
  const webcamRef = useRef<Webcam>(null);
  const [imgSrc, setImgSrc] = useState<string | null>(null);
  const [isFocusing, setIsFocusing] = useState(false);

  const applyFocusConstraints = useCallback(async () => {
    const videoTrack = (webcamRef.current?.video?.srcObject as MediaStream)?.getVideoTracks()[0];
    if (!videoTrack) return;

    try {
      const capabilities = videoTrack.getCapabilities() as any;
      const constraints: any = {};

      // Attempt to set continuous focus if supported
      if (capabilities.focusMode?.includes('continuous')) {
        constraints.focusMode = 'continuous';
      }

      // If the browser supports manual focus distance, we could potentially use it,
      // but 'continuous' is usually better for a general "lock" feel on mobile.
      
      if (Object.keys(constraints).length > 0) {
        setIsFocusing(true);
        await videoTrack.applyConstraints({ advanced: [constraints] } as any);
        setTimeout(() => setIsFocusing(false), 2000);
      }
    } catch (err) {
      console.warn('Focus constraints not supported:', err);
    }
  }, []);

  const capture = useCallback(() => {
    const imageSrc = webcamRef.current?.getScreenshot();
    if (imageSrc) {
      setImgSrc(imageSrc);
    }
  }, [webcamRef]);

  const retake = () => setImgSrc(null);

  const confirm = () => {
    if (imgSrc) {
      // Remove data:image/jpeg;base64, prefix
      const base64 = imgSrc.split(',')[1];
      onCapture(base64);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/90 flex flex-col items-center justify-center p-6 backdrop-blur-sm">
      <div className="w-full max-w-2xl bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl">
        <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
          <h3 className="text-xs font-mono uppercase tracking-widest text-zinc-400">Biometric Capture</h3>
          <button onClick={onClose} className="text-zinc-500 hover:text-zinc-300 transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="relative aspect-video bg-black flex items-center justify-center">
          {imgSrc ? (
            <img src={imgSrc} alt="Captured" className="w-full h-full object-contain" />
          ) : (
            <Webcam
              {...({
                audio: false,
                ref: webcamRef,
                screenshotFormat: "image/jpeg",
                onUserMedia: applyFocusConstraints,
                videoConstraints: {
                  facingMode: "environment",
                  width: 1280,
                  height: 720
                },
                className: "w-full h-full object-cover"
              } as any)}
            />
          )}
          
          {!imgSrc && (
            <>
              <div className="absolute inset-0 border-2 border-emerald-500/20 pointer-events-none">
                <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1px] bg-emerald-500/30 animate-pulse" />
                <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[1px] bg-emerald-500/30 animate-pulse" />
              </div>
              
              {/* Focus Lock Indicator */}
              <div className="absolute top-4 left-4 flex items-center gap-2 px-2 py-1 bg-black/50 backdrop-blur-md rounded border border-emerald-500/30">
                <div className={`w-1.5 h-1.5 rounded-full ${isFocusing ? 'bg-yellow-500 animate-ping' : 'bg-emerald-500'}`} />
                <span className="text-[8px] font-mono uppercase tracking-tighter text-emerald-500">
                  {isFocusing ? 'Adjusting Focus...' : 'Focus Locked'}
                </span>
              </div>
            </>
          )}
        </div>

        <div className="p-6 flex items-center justify-center gap-4">
          {imgSrc ? (
            <>
              <button
                onClick={retake}
                className="flex items-center gap-2 px-6 py-3 bg-zinc-800 border border-zinc-700 rounded-lg text-[10px] font-mono uppercase tracking-widest hover:bg-zinc-700 transition-colors"
              >
                <RefreshCw size={14} />
                Retake
              </button>
              <button
                onClick={confirm}
                className="flex items-center gap-2 px-6 py-3 bg-emerald-500 text-black rounded-lg text-[10px] font-mono uppercase tracking-widest hover:bg-emerald-400 transition-colors shadow-lg shadow-emerald-500/20"
              >
                <Check size={14} />
                Confirm Capture
              </button>
            </>
          ) : (
            <div className="flex items-center gap-4">
              <button
                onClick={capture}
                className="flex items-center gap-2 px-8 py-4 bg-emerald-500 text-black rounded-full text-xs font-mono uppercase tracking-widest hover:bg-emerald-400 transition-all transform hover:scale-105 shadow-xl shadow-emerald-500/30"
              >
                <Camera size={20} />
                Capture Sample
              </button>
              <button
                onClick={applyFocusConstraints}
                disabled={isFocusing}
                className="p-4 bg-zinc-800 border border-zinc-700 rounded-full text-zinc-400 hover:text-emerald-500 hover:border-emerald-500/50 transition-all disabled:opacity-50"
                title="Re-focus"
              >
                <RefreshCw size={20} className={isFocusing ? 'animate-spin' : ''} />
              </button>
            </div>
          )}
        </div>
      </div>
      <p className="mt-6 text-[10px] font-mono text-zinc-500 uppercase tracking-widest">
        Align fingerprint within the focal area for optimal analysis
      </p>
    </div>
  );
};
