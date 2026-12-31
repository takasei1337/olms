import { Copyright } from 'lucide-react';
import courtyard from '@/assets/campus-courtyard.jpg';
import road from '@/assets/campus-road.jpg';
import { cn } from '@/lib/utils';

const photos = {
  courtyard: {
    src: courtyard,
    author: 'Dungnhincainay',
    file: 'D6_D8.jpg',
    position: 'object-[58%_center] max-sm:h-[calc(clamp(9rem,31dvh,22rem)+2rem)] max-sm:object-bottom',
  },
  road: {
    src: road,
    author: 'CONG_TRANVAN',
    file: 'Hanoi_University_of_Science_and_Technology.jpg',
    position: 'object-[72%_center]',
  },
};

// Wikimedia Commons thumbnails, framed with object-fit. Both photos are CC BY-SA 4.0.
// https://creativecommons.org/licenses/by-sa/4.0/
export function CampusPhoto({ scene }: { scene: keyof typeof photos }) {
  const photo = photos[scene];
  const credit = `Ảnh © ${photo.author} — Wikimedia Commons — CC BY-SA 4.0`;
  return (
    <>
      <img
        alt=""
        src={photo.src}
        className={cn('pointer-events-none absolute inset-0 -z-20 size-full object-cover', photo.position)}
      />
      <a
        href={`https://commons.wikimedia.org/wiki/File:${photo.file}`}
        target="_blank"
        rel="noopener noreferrer"
        title={credit}
        aria-label={credit}
        className={cn(
          'absolute bottom-3 right-3 z-10 grid size-8 place-items-center rounded-full bg-black/55 text-white hover:bg-black/80 focus-visible:outline-white',
          scene === 'courtyard' && 'max-sm:bottom-auto max-sm:top-3'
        )}
      >
        <Copyright className="size-4" aria-hidden="true" />
      </a>
    </>
  );
}
