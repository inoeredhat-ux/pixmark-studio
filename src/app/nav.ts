import type { IconName } from '../components/Icon';
import type { Route } from '../types';

export interface NavItem {
  route: Route;
  label: string;
  short: string;
  icon: IconName;
  description: string;
}

export const NAV: NavItem[] = [
  { route: 'dashboard', label: 'Dashboard', short: 'Home', icon: 'home', description: 'Overview, recent work and quick actions' },
  { route: 'watermark', label: 'Watermark Studio', short: 'Studio', icon: 'stamp', description: 'Text & logo watermarks with live preview' },
  { route: 'batch', label: 'Batch Watermark', short: 'Batch', icon: 'batch', description: 'Watermark hundreds of photos at once' },
  { route: 'resize', label: 'Image Resizer', short: 'Resize', icon: 'resize', description: 'Pixels, percent and social media sizes' },
  { route: 'compress', label: 'Image Compressor', short: 'Compress', icon: 'compress', description: 'Smaller files, verified sizes' },
  { route: 'convert', label: 'Image Converter', short: 'Convert', icon: 'convert', description: 'JPG · PNG · WebP conversion' },
  { route: 'editor', label: 'Photo Editor', short: 'Edit', icon: 'editor', description: 'Crop, rotate, adjust and filters' },
  { route: 'presets', label: 'Preset Manager', short: 'Presets', icon: 'presets', description: 'Save and reuse your settings' },
  { route: 'settings', label: 'Settings', short: 'Settings', icon: 'settings', description: 'Export defaults, theme and storage' },
];

export const navItem = (r: Route) => NAV.find((n) => n.route === r)!;
