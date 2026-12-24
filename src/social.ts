// Used by the local dashboard, public build and browser export. No profile or filesystem access.
export const platforms: Record<string, string> = {
  douyin: '抖音',
  kuaishou: '快手',
  channels: '视频号',
  bilibili: 'B 站',
  xiaohongshu: '小红书',
};

export function chaptersFor(platform: string, shots: { from: number; headline?: string }[]) {
  if (platform !== 'bilibili') return '';
  return shots
    .filter((s, i, a) => !i || s.headline !== a[i - 1].headline)
    .map(
      (s) =>
        new Date(Math.floor(s.from / 30) * 1000).toISOString().slice(14, 19) + ' ' + s.headline,
    )
    .join('\n');
}

const strings = (raw: unknown) =>
  Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string' && !!v.trim()) : [];

export function displayPost(row: {
  platform: string;
  titles?: unknown;
  caption?: unknown;
  tags?: unknown;
  chapters?: unknown;
}) {
  return {
    platform: row.platform,
    name: platforms[row.platform],
    titles: strings(row.titles),
    caption: typeof row.caption === 'string' ? row.caption : '',
    tags: strings(row.tags)
      .map((tag) => tag.replace(/^#+/, ''))
      .filter(Boolean),
    chapters: typeof row.chapters === 'string' ? row.chapters : '',
  };
}

export type Post = ReturnType<typeof displayPost>;
export const hashtags = (post: Post) => post.tags.map((t) => '#' + t).join(' ');
export const postText = (post: Post) =>
  [post.titles[0], post.caption, hashtags(post), post.chapters].filter(Boolean).join('\n\n');

export function postFiles(posts: Post[]) {
  const files = posts.map((post) => ({
    name: post.platform + '.md',
    text:
      '# ' +
      postText(post) +
      '\n\n## 备选标题\n\n' +
      post.titles
        .slice(1)
        .map((t) => '- ' + t)
        .join('\n') +
      '\n',
    label: post.name + '文案',
  }));
  files.push({
    name: 'publish.json',
    text: JSON.stringify(posts, null, 2) + '\n',
    label: '完整文案',
  });
  return files;
}
