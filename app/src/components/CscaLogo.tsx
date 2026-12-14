import React from 'react';

interface CscaLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const CscaLogo: React.FC<CscaLogoProps> = ({ className = '', size = 'md' }) => {
  const dimension = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-14 w-14' : 'h-10 w-10 sm:h-11 sm:w-11';
  return <span className={`inline-flex shrink-0 ${dimension} ${className}`} aria-hidden="true">
    <svg viewBox="0 0 48 48" fill="none" className="h-full w-full" xmlns="http://www.w3.org/2000/svg">
      <rect width="48" height="48" rx="12" fill="#1D4ED8" />
      <path d="M12 15.5C16.5 14.4 20.1 15.3 24 18.2V35C20.1 32.1 16.5 31.2 12 32.3V15.5Z" fill="#DBEAFE" />
      <path d="M36 15.5C31.5 14.4 27.9 15.3 24 18.2V35C27.9 32.1 31.5 31.2 36 32.3V15.5Z" fill="white" />
      <path d="M17 20.2L20.5 21.1M17 24.5L20.5 25.4M27.5 21.1L31 20.2M27.5 25.4L31 24.5" stroke="#2563EB" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M18 10H30" stroke="#93C5FD" strokeWidth="2" strokeLinecap="round" />
    </svg>
  </span>;
};
