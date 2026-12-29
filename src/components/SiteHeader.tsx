'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Show, UserButton } from '@clerk/nextjs';

const NAV = [
  { href: '/about', label: 'About' },
  { href: '/services', label: 'Services' },
  { href: '/tutor', label: 'Tutor' },
  { href: '/modeler', label: 'Modeler' },
  { href: '/rnd', label: 'R&D' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/support', label: 'Support' },
];

const LINK = 'font-mono text-[11px] uppercase tracking-[0.15em] transition-colors hover:text-[#0a1628]';

export default function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => path === href || path.startsWith(`${href}/`);

  const links = NAV.map((item) => (
    <Link
      key={item.href}
      href={item.href}
      onClick={() => setOpen(false)}
      aria-current={active(item.href) ? 'page' : undefined}
      className={`${LINK} py-2 lg:py-0 ${active(item.href) ? 'text-black underline underline-offset-8' : 'text-neutral-600'}`}
    >
      {item.label}
    </Link>
  ));
  const account = (
    <>
      <Show when="signed-out">
        <Link href="/sign-in" className={`${LINK} text-black`}>
          Sign in
        </Link>
      </Show>
      <Show when="signed-in">
        <UserButton />
      </Show>
    </>
  );

  return (
    <header className="border-b border-neutral-200 bg-white sticky top-0 z-40">
      <div className="max-w-6xl mx-auto px-6 lg:px-10 h-[68px] flex items-center justify-between gap-6">
        <Link href="/" className="font-serif text-xl lg:text-2xl text-black tracking-tight whitespace-nowrap">
          STAR Labs
        </Link>
        <nav aria-label="Main" className="hidden lg:flex items-center gap-7">
          {links}
          {account}
        </nav>
        <div className="flex items-center gap-5 lg:hidden">
          {account}
          <button
            type="button"
            aria-expanded={open}
            aria-controls="site-menu"
            onClick={() => setOpen((o) => !o)}
            className={`${LINK} text-black py-2`}
          >
            {open ? 'Close' : 'Menu'}
          </button>
        </div>
      </div>
      {open && (
        <nav id="site-menu" aria-label="Main" className="lg:hidden border-t border-neutral-200 px-6 py-4 flex flex-col gap-2">
          {links}
        </nav>
      )}
    </header>
  );
}
