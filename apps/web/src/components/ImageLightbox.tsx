import type { ReactNode } from 'react';

export function ImageLightbox(props: { attachmentId: string; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      onClick={props.onClose}
    >
      <button
        type="button"
        className="safe-top absolute right-4 top-4 rounded bg-white/20 px-3 py-1 text-sm text-white"
        onClick={props.onClose}
      >
        关闭
      </button>
      <img
        src={`/api/c/attachments/${props.attachmentId}?variant=original`}
        alt="大图"
        className="max-h-[90vh] max-w-full rounded-lg object-contain"
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}

export function ModalBackdrop({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      {children}
    </div>
  );
}
