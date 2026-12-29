import Image from 'next/image';
import type { PatronProfile } from '@/lib/content';

export function PatronCard({ patron }: { patron: PatronProfile }) {
  return (
    <article
      id={patron.id}
      className="flex h-full scroll-mt-28 flex-col gap-5 rounded-2xl border border-kedar-navy/10 bg-white p-6 shadow-card transition-shadow hover:shadow-lg sm:flex-row sm:gap-6 sm:p-8"
    >
      <Image
        src={patron.image}
        alt={patron.name}
        width={144}
        height={180}
        className="h-[180px] w-36 shrink-0 rounded-2xl object-cover"
      />
      <div>
        <h3 className="font-serif text-2xl font-bold text-kedar-navy">{patron.name}</h3>
        <p className="mt-1 text-sm font-semibold text-kedar-gold-dark">{patron.designation}</p>
        {patron.subtitle && (
          <p className="mt-1 text-sm text-kedar-navy">{patron.subtitle}</p>
        )}
        {patron.affiliation && (
          <p className="mt-1 text-sm italic leading-relaxed text-kedar-navy/70">{patron.affiliation}</p>
        )}
        <p className="mt-3 text-sm leading-relaxed text-kedar-navy/80">{patron.bio}</p>
      </div>
    </article>
  );
}
