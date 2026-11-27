import { Icon as Iconify } from '@iconify/react';
import data from './icons.json';
const icons = data.icons as Record<string, { body: string }>;
export function Icon({ name, size = 20, className = '' }: { name: string; size?: number; className?: string }) {
  const key = name === 'magnifer-linear' ? 'magnifier-linear' : name;
  return <Iconify icon={{ ...icons[key], width: 24, height: 24 }} width={size} height={size} className={className} aria-hidden="true" />;
}
