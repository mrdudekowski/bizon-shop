import type { CSSProperties } from "react";
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronRight, CircleDot,
  ClipboardList, Disc3, FileText, Grid2X2, Image, List, Mail,
  Monitor, MoreHorizontal, Newspaper, Plus, RefreshCcw, ShoppingBag, Signpost,
  Smartphone, Tablet, Trash2, Upload, Users, X,
} from "lucide-react";

const icons = {
  tires: CircleDot, directions: Signpost, wheels: Disc3, shop: ShoppingBag,
  pages: FileText, materials: Newspaper, users: Users,
  publications: ClipboardList, requests: Mail, arrow: ChevronRight,
  plus: Plus, image: Image, trash: Trash2, more: MoreHorizontal, upload: Upload,
  up: ArrowUp, down: ArrowDown, back: ArrowLeft, forward: ArrowRight,
  close: X, list: List, tiles: Grid2X2, desktop: Monitor,
  tablet: Tablet, phone: Smartphone, retry: RefreshCcw,
} as const;

export type IconName = keyof typeof icons;

/** Decorative only. The parent control supplies its visible text or accessible name. */
export function Icon({ name, size = 20, style, className }: { name: IconName; size?: number; style?: CSSProperties; className?: string }) {
  const Component = icons[name];
  return <Component size={size} strokeWidth={2} aria-hidden="true" focusable="false" style={{ ...(name === "upload" ? { marginRight: 8 } : {}), ...style }} className={className} />;
}
