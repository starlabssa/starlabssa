'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/tutor', label: 'Tutor' },
  { href: '/modeler', label: 'Modeler' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/support', label: 'Support' },
  { href: '/terms', label: 'Terms' },
  { href: '/privacy', label: 'Privacy' },
];

export default function SiteFooter() {
  // The tutor is a full-height app; a footer would push its input off screen.
  if (usePathname() === '/tutor') return null;
  return (
    <footer className="border-t border-neutral-200 bg-white text-black">
      <div className="max-w-6xl mx-auto px-6 lg:px-10 py-10 flex flex-col sm:flex-row gap-6 sm:items-center justify-between">
        <p className="text-sm text-neutral-600">STAR Labs, Saudi Arabia</p>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="text-neutral-700 hover:text-black hover:underline underline-offset-4">
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
