import type { MetadataRoute } from 'next';
import { listTemplates } from '@/lib/modeler/templates';

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ['', '/about', '/services', '/services/modeling', '/services/printing', '/rnd', '/support', '/tutor', '/modeler', '/pricing', '/terms', '/privacy'];
  return [...pages, ...listTemplates().map((t) => `/modeler/${t.id}`)].map((p) => ({ url: `https://www.starlabssa.com${p}` }));
}
