import SiteHeader from './SiteHeader';

export default function LegalPage({ title, updated, sections }: { title: string; updated: string; sections: [string, string[]][] }) {
  return (
    <main className="min-h-screen bg-white text-black">
      <SiteHeader />
      <article className="max-w-2xl mx-auto px-6 py-16 lg:py-24">
        <h1 className="font-serif text-4xl lg:text-5xl mb-3">{title}</h1>
        <p className="text-sm text-neutral-600 mb-12">Last updated {updated}</p>
        {sections.map(([heading, paragraphs]) => (
          <section key={heading} className="mb-10">
            <h2 className="font-serif text-2xl mb-3">{heading}</h2>
            {paragraphs.map((p) => (
              <p key={p} className="text-neutral-700 leading-relaxed mb-3">{p}</p>
            ))}
          </section>
        ))}
      </article>
    </main>
  );
}
