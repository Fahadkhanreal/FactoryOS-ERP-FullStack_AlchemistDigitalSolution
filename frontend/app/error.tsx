'use client';

import React from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#EEF0F2] flex items-center justify-center p-4">
      <div className="bg-white border border-[#D5DAE0] rounded-[8px] p-6 max-w-md w-full text-center space-y-3">
        <h2 className="font-heading text-[22px] font-bold text-[#17212B]">
          Something went wrong
        </h2>
        <p className="text-[14px] text-[#5B6875]">
          {error.message || 'An unexpected error occurred while loading this page.'}
        </p>
        <button
          type="button"
          onClick={reset}
          className="min-h-[40px] px-4 rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
