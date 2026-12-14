import React, { useState, useEffect, useRef } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { useModalClose } from '../hooks/useModalClose';

const ImagePreviewModal = ({ isOpen, imageSrc, title = 'Student Photo', onClose }) => {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });

  useModalClose(Boolean(isOpen && imageSrc), onClose);

  useEffect(() => {
    if (isOpen && imageSrc) {
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    }
  }, [isOpen, imageSrc]);

  if (!isOpen || !imageSrc) return null;

  const handleZoomIn = () => setZoom((z) => Math.min(4, +(z + 0.5).toFixed(2)));
  const handleZoomOut = () => {
    setZoom((z) => {
      const next = Math.max(1, +(z - 0.5).toFixed(2));
      if (next === 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };
  const handleReset = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const handleToggleDoubleTap = () => {
    if (zoom > 1) {
      handleReset();
    } else {
      setZoom(2);
    }
  };

  const startDrag = (clientX, clientY) => {
    if (zoom <= 1) return;
    setIsDragging(true);
    dragStartRef.current = { x: clientX - offset.x, y: clientY - offset.y };
  };

  const moveDrag = (clientX, clientY) => {
    if (!isDragging || zoom <= 1) return;
    setOffset({
      x: clientX - dragStartRef.current.x,
      y: clientY - dragStartRef.current.y
    });
  };

  const endDrag = () => setIsDragging(false);

  const handleWheel = (e) => {
    e.preventDefault();
    if (e.deltaY < 0) handleZoomIn();
    else handleZoomOut();
  };

  return (
    <div
      className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-[120] flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="relative max-w-lg w-full bg-slate-900 rounded-3xl p-3 sm:p-4 shadow-2xl border border-white/10 flex flex-col items-center animate-in zoom-in-95 max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="w-full flex items-center justify-between gap-2 pb-2.5 px-1 text-white/90 shrink-0">
          <span className="text-xs sm:text-sm font-bold truncate">{title || 'Student Photo'}</span>
          <button
            type="button"
            aria-label="Close Preview"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white/80 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            title="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Interactive Image Viewport */}
        <div
          className={`w-full flex-1 min-h-[260px] max-h-[65dvh] rounded-2xl bg-black overflow-hidden flex items-center justify-center select-none touch-none ${
            zoom > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
          }`}
          onWheel={handleWheel}
          onDoubleClick={handleToggleDoubleTap}
          onMouseDown={(e) => startDrag(e.clientX, e.clientY)}
          onMouseMove={(e) => moveDrag(e.clientX, e.clientY)}
          onMouseUp={endDrag}
          onMouseLeave={endDrag}
          onTouchStart={(e) => {
            if (e.touches.length === 1) startDrag(e.touches[0].clientX, e.touches[0].clientY);
          }}
          onTouchMove={(e) => {
            if (e.touches.length === 1) moveDrag(e.touches[0].clientX, e.touches[0].clientY);
          }}
          onTouchEnd={endDrag}
        >
          <img
            src={imageSrc}
            alt={title || 'Enlarged Photo'}
            draggable={false}
            onClick={() => {
              if (zoom === 1) handleZoomIn();
            }}
            style={{
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
              transition: isDragging ? 'none' : 'transform 150ms ease-out'
            }}
            className="max-w-full max-h-[65dvh] object-contain select-none"
          />
        </div>

        {/* Zoom Controls Footer */}
        <div className="w-full flex items-center justify-between pt-3 px-1 gap-2 shrink-0">
          <span className="text-[11px] text-white/60 font-medium hidden sm:inline">
            {zoom > 1 ? 'Drag to pan • Double-click to reset' : 'Click or pinch/scroll to zoom'}
          </span>
          <div className="flex items-center gap-1.5 ml-auto bg-white/10 rounded-xl p-1 border border-white/10">
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={zoom <= 1}
              className="p-2 rounded-lg text-white hover:bg-white/15 disabled:opacity-40 transition-colors cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut size={16} />
            </button>
            <span className="font-mono text-xs font-bold text-white px-2 min-w-[46px] text-center">
              {zoom.toFixed(1)}x
            </span>
            <button
              type="button"
              onClick={handleZoomIn}
              disabled={zoom >= 4}
              className="p-2 rounded-lg text-white hover:bg-white/15 disabled:opacity-40 transition-colors cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn size={16} />
            </button>
            {zoom > 1 && (
              <button
                type="button"
                onClick={handleReset}
                className="p-2 rounded-lg text-amber-300 hover:bg-white/15 transition-colors cursor-pointer"
                title="Reset Zoom"
              >
                <RotateCcw size={15} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ImagePreviewModal;
