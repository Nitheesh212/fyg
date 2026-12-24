import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { AuthForm } from './AuthForm';

export function AuthModal() {
  const prefersReducedMotion = useReducedMotion();
  const { authPrompt, closeAuthModal, setAuthModalMode } = useAuth();

  useEffect(() => {
    if (!authPrompt.isOpen) return;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuthModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [authPrompt.isOpen, closeAuthModal]);

  return (
    <AnimatePresence>
      {authPrompt.isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Account sign in"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          onClick={closeAuthModal}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 px-4 backdrop-blur-xl"
        >
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.99 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md border border-[#eae8e3]/[0.12] bg-[#0c0c0f] p-7 shadow-[0_40px_100px_-20px_rgba(0,0,0,0.96)] md:p-8"
          >
            <button
              type="button"
              onClick={closeAuthModal}
              aria-label="Close sign in dialog"
              className="absolute right-5 top-5 flex h-8 w-8 items-center justify-center rounded-full text-[#8e8d8a] transition-colors hover:bg-[#eae8e3]/[0.06] hover:text-[#eae8e3]"
            >
              <X className="h-4 w-4" strokeWidth={1.6} />
            </button>

            <AuthForm
              mode={authPrompt.mode}
              onModeChange={setAuthModalMode}
              onSuccess={closeAuthModal}
              reason={authPrompt.reason}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
