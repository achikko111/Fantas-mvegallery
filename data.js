/**
 * 站点内容配置 —— 唯一需要编辑的文件（后续替换图片时只改这里 + 放入 assets/）
 *
 * image: 可选。留空 '' 时使用程序化占位纹理；
 *        填入 './assets/01.jpg' 等路径后自动加载本地图片。
 * palette: 程序化占位纹理的配色 [背景, 主色, 辅色]。
 */
export const SITE = {
  name: 'Fantas mvegallery',
  role: 'Moving Image Gallery',
  tagline: 'An editorial study of space, light and motion.',
  intro: 'A moving image gallery',
  year: '2026',
};

export const PROJECTS = [
  {
    slug: 'the-street',
    title: 'The Street',
    subtitle: 'Reflexion or reflection?',
    category: 'Interior Architecture & Residential',
    year: '2026',
    image: '',
    palette: ['#c9c2b6', '#4a5b57', '#e8dcd0'],
    description:
      'A study of the threshold between interior and exterior. Light is treated as a material: it bends across surfaces, softens edges, and slowly redraws the architecture over the course of a day.',
  },
  {
    slug: 'still-water',
    title: 'Still Water',
    subtitle: 'On the surface of silence',
    category: 'Interior Architecture & Residential',
    year: '2026',
    image: '',
    palette: ['#b8c4c3', '#2f4a52', '#dfe6e2'],
    description:
      'A quiet room organised around a single reflected plane. Every object is placed in relation to its double, and the composition only resolves when the viewer begins to move.',
  },
  {
    slug: 'soft-monument',
    title: 'Soft Monument',
    subtitle: 'Weight without hardness',
    category: 'Furniture & Object Design',
    year: '2025',
    image: '',
    palette: ['#d7cdc0', '#7a5a4c', '#efe6da'],
    description:
      'Furniture conceived as gentle monuments — monumental in presence, soft in touch. Curved volumes hold the eye without demanding attention, and shadows do the structural work.',
  },
  {
    slug: 'north-light',
    title: 'North Light',
    subtitle: 'A room drawn by the sky',
    category: 'Interior Architecture & Residential',
    year: '2025',
    image: '',
    palette: ['#c4ccd4', '#3c4a63', '#e7e9ec'],
    description:
      'The space is calibrated to the cool, even light of the north. Materials were selected for how they hold that light: lime plaster, pale oak, brushed steel, and linen.',
  },
  {
    slug: 'after-hours',
    title: 'After Hours',
    subtitle: 'The building at rest',
    category: 'Set Design & Scenography',
    year: '2025',
    image: '',
    palette: ['#a9a6ad', '#33323d', '#d8d2d8'],
    description:
      'An exploration of architecture after occupation. Windows keep a last trace of warmth, the street keeps a last trace of movement, and the scene sits between function and memory.',
  },
  {
    slug: 'terracotta',
    title: 'Terracotta',
    subtitle: 'Earth, held in a frame',
    category: 'Furniture & Object Design',
    year: '2024',
    image: '',
    palette: ['#d8b6a0', '#8a4a37', '#f0ddd0'],
    description:
      'A collection shaped by hand and by gravity. The surfaces carry the small irregularities of making, so that each piece records the pressure and patience of its own production.',
  },
];

export const CATEGORIES = [...new Set(PROJECTS.map((p) => p.category))];
