'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { ROLE_HOME } from '@/lib/types';

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading && user) {
      router.replace(ROLE_HOME[user.role]);
    }
  }, [user, loading, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const loggedIn = await login(email, password);
      router.push(ROLE_HOME[loggedIn.role]);
    } catch {
      setError('Email or password is incorrect.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-[100dvh] grid grid-cols-1 lg:grid-cols-2 bg-[#EEF0F2] text-[#17212B]">
      {/* Left Panel */}
      <section className="bg-[#1F2D3A] text-white flex flex-col justify-center gap-[20px] py-8 px-6 lg:px-[56px]">
        <h1 className="font-heading font-bold text-[36px] sm:text-[60px] leading-none tracking-tight">
          Factory
          <span className="inline-block bg-[#F2B705] text-[#17212B] ml-2 px-2">
            OS
          </span>
        </h1>

        <p className="text-[18px] leading-relaxed text-white/85 max-w-[448px]">
          Every batch, from the machine operator to finished-goods stock, seen by the people
          responsible for it.
        </p>

        <div className="hidden sm:block w-fit bg-white rounded-[4px] p-4 text-[#17212B]">
          <div className="flex items-center gap-[2px]" aria-hidden="true">
            <span className="w-[16px] h-[10px] -skew-x-12 bg-[#1F2D3A] block" />
            <span className="w-[16px] h-[10px] -skew-x-12 bg-[#1F2D3A] block" />
            <span className="w-[16px] h-[10px] -skew-x-12 bg-[#1F2D3A] block" />
            <span className="w-[16px] h-[10px] -skew-x-12 bg-[#D5DAE0] block" />
            <span className="w-[16px] h-[10px] -skew-x-12 bg-[#D5DAE0] block" />
          </div>
          <p className="mt-2 text-[14px] text-[#17212B]">
            Assigned, submitted, approved, inspected, in stock
          </p>
        </div>
      </section>

      {/* Right Panel */}
      <section className="bg-[#EEF0F2] flex items-start lg:items-center justify-center">
        <div className="w-full max-w-[448px] mx-auto py-8 px-5">
          <h2 className="font-heading text-[24px] font-bold text-[#17212B] mb-4">Sign in</h2>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label
                htmlFor="login-email"
                className="block text-[14px] font-medium text-[#17212B] mb-1"
              >
                Email
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-white border border-[#D5DAE0] rounded-[6px] min-h-[42px] py-[9px] px-[11px] text-[16px] md:text-[14px] text-[#17212B] focus-visible:outline-2 focus-visible:outline-[#2A78D6] focus-visible:outline-offset-2"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-[14px] font-medium text-[#17212B] mb-1"
              >
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-white border border-[#D5DAE0] rounded-[6px] min-h-[42px] py-[9px] px-[11px] text-[16px] md:text-[14px] text-[#17212B] focus-visible:outline-2 focus-visible:outline-[#2A78D6] focus-visible:outline-offset-2"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="bg-[#FDE4E4] text-[#9B1C1C] text-[14px] rounded-[4px] p-2"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold min-h-[40px] rounded-[6px] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[#2A78D6] focus-visible:outline-offset-2"
            >
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
