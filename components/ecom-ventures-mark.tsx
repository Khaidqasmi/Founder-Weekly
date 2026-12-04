import Image from 'next/image'

// Original agency artwork, displayed tightly so it stays legible in the mobile header.
export function EcomVenturesMark({ compact = false }: { compact?: boolean }) {
  return <span className={compact
    ? 'relative block h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[#060606]'
    : 'relative block h-11 w-[112px] shrink-0 overflow-hidden rounded-lg bg-[#060606]'}>
    <Image unoptimized src="/ecom-ventures-wordmark.webp" alt="Ecom Ventures"
      width={compact ? 74 : 136} height={compact ? 74 : 136}
      className={'absolute left-1/2 top-1/2 h-auto max-w-none -translate-x-1/2 ' +
        (compact ? 'w-[74px] -translate-y-[46%] [clip-path:inset(0_0_43%_0)]' : 'w-[136px] -translate-y-1/2')} />
  </span>
}
