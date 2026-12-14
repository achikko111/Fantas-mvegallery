/**
 * 站点内容配置 —— 唯一需要编辑的文件
 * image: 本地图片路径。替换为你自己的图片时，覆盖 assets/ 下的同名文件即可。
 * 同一张图片会同时用于：加载菱形动画、Slider、Grid、详情页。
 */
export const SITE = {
  name: 'Fantas mvegallery',
  role: 'Designer & Interior architect',
  tagline: 'Interior architecture, objects and images.',
  year: '2026',
};

const CAT = {
  all: 'All categories',
  interior: 'Interior Architecture & Residential',
  retail: 'Retail & Commercial',
  furniture: 'Furniture & Object Design',
  photo: 'Photography & Communication',
};

export const CATEGORIES = [
  { id: 'all', label: CAT.all },
  { id: 'interior', label: CAT.interior },
  { id: 'retail', label: CAT.retail },
  { id: 'furniture', label: CAT.furniture },
  { id: 'photo', label: CAT.photo },
];

const TITLES = [
  ['The Light Fixture', 'furniture'], ['Night Pool', 'interior'], ['The Rooftop', 'interior'],
  ['Villa Rizzo', 'retail'], ['Folded Steel', 'furniture'], ['The White Room', 'interior'],
  ['Silk Study', 'furniture'], ['Soft Architecture', 'interior'], ['Courtyard House', 'interior'],
  ['Gallery No. 4', 'photo'], ['The Archive', 'interior'], ['Maison Bleue', 'interior'],
  ['Concrete & Linen', 'interior'], ['Red Chair', 'furniture'], ['The Passage', 'photo'],
  ['North Studio', 'interior'], ['Blue Print', 'photo'], ['Tower View', 'interior'],
  ['The Complex', 'interior'], ['Lakeside', 'interior'], ['Valley House', 'interior'],
  ['Skyline', 'photo'], ['Corner Shop', 'retail'], ['Showroom', 'retail'],
  ['The Lamp', 'furniture'], ['Open Window', 'interior'], ['Marble Study', 'furniture'],
  ['Little Theatre', 'retail'], ['Terracotta', 'furniture'], ['Winter Light', 'interior'],
];

export const PROJECTS = TITLES.map(([title, cat], i) => ({
  slug: `project-${String(i + 1).padStart(2, '0')}`,
  index: i,
  title,
  subtitle: 'A study of space, light and material.',
  category: CAT[cat],
  categoryId: cat,
  year: String(2022 + (i % 5)),
  image: `./assets/${String(i + 1).padStart(2, '0')}.jpg`,
  description:
    `${title} — an exploration of the relationship between interior space and the light that defines it. ` +
    `Materials were chosen for how they hold shadow and time, allowing the architecture to be read slowly, frame by frame.`,
}));
