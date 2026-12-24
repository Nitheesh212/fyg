import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AuthForm } from '../components/AuthForm';
import { useAuth } from '../context/AuthContext';

export function AuthPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, isLoading } = useAuth();
  const initialMode = searchParams.get('mode') === 'register' ? 'register' : 'login';
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);

  useEffect(() => {
    if (!isLoading && user) {
      navigate('/profile', { replace: true });
    }
  }, [isLoading, navigate, user]);

  const handleModeChange = (next: 'login' | 'register') => {
    setMode(next);
    setSearchParams(next === 'register' ? { mode: 'register' } : {}, { replace: true });
  };

  return (
    <main className="flex min-h-[100svh] items-center justify-center px-6 pt-24 pb-20">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-md border border-[#eae8e3]/[0.09] bg-[#0b0b0e] p-8 md:p-10"
      >
        <AuthForm
          mode={mode}
          onModeChange={handleModeChange}
          onSuccess={() => navigate('/profile')}
        />
      </motion.div>
    </main>
  );
}
