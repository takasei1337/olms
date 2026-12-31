import mark from '@/assets/olms.svg';

export function Brand() {
  return (
    <span translate="no" className="inline-flex items-center gap-2.5 text-2xl font-extrabold tracking-tight text-brand-900 dark:text-brand-50">
      <img src={mark} width="44" height="40" alt="" className="w-10 shrink-0 dark:brightness-125" />
      OLMS
    </span>
  );
}
