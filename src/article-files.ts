import { ArticleFragment, type Candidate } from './ingest.ts';
import { join, write } from './io.ts';

// Keep machine-readable links separate from copy intended for speech.
export function writeArticleFiles(dir: string, text: string, candidates: Candidate[]) {
  const links = candidates.filter((item) => item.kind === 'image').map((item) => item.url);
  write(join(dir, 'media-candidates.json'), candidates);
  write(join(dir, 'image-links.txt'), links.length ? links.join('\n') + '\n' : '');
  write(join(dir, 'article.txt'), text.trim() + '\n');
}

export function keepFragment(work: string, err: unknown) {
  if (!(err instanceof ArticleFragment) || (!err.text && !err.candidates.length)) return;
  const dir = join(work, 'partial');
  writeArticleFiles(dir, err.text, err.candidates);
  write(join(dir, 'preview.json'), {
    url: err.url,
    complete: false,
    capturedAt: new Date().toISOString(),
    characters: err.text.length,
    mediaCandidates: err.candidates.length,
  });
}
