'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { ROLE_HOME } from '@/lib/types';
import { LoadingSkeleton } from '@/components/States';

export default function HomePage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (user) {
      router.replace(ROLE_HOME[user.role]);
    } else {
      router.replace('/login');
    }
  }, [user, loading, router]);

  return (
    <div className="min-h-screen bg-[#EEF0F2] p-6 max-w-5xl mx-auto">
      <LoadingSkeleton rows={4} />
    </div>
  );
}
