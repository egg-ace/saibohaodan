import { z } from "zod";
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const text = z.string().trim().max(300).default("");
const link = z.url({ protocol: /^https?$/ }).max(2048);
export const image = z
  .union([
    z.url({ protocol: /^https$/ }).max(2048),
    z.string().regex(/^\/api\/image\/[a-f0-9-]{36}\.(png|jpg|webp|gif)$/),
    z.literal(""),
  ])
  .default("");
const flag = z.union([z.literal(0), z.literal(1)]).default(0);
export const category = z.object({
  id,
  name: z.string().trim().min(1).max(24),
  position: z.int().min(0).max(9999),
  hidden: flag,
});
export const settings = z.object({
  id: z.literal(1),
  title: z.string().trim().min(1).max(32),
  notice: text,
  qr: image,
  logo: image,
});
export const egg = z.object({
  id,
  category: id,
  title: z.string().trim().min(1).max(80),
  summary: z.string().trim().min(1).max(300),
  url: link,
  article: link.or(z.literal("")).default(""),
  image,
  details: z.string().max(10000).default(""),
  tags: text,
  quota: text,
  requirements: text,
  card: text,
  region: text,
  expires: z.iso.date().or(z.literal("")).default(""),
  pinned: flag,
  status: z.enum(["live", "expired", "draft", "hidden", "deleted"]),
  created: z.int().positive(),
});
export const bundle = z.object({
  categories: category.array().max(100),
  eggs: egg.array().max(5000),
  settings,
});
export type Egg = z.infer<typeof egg> & {
  total?: number;
  litAt?: number | null;
};
export type Category = z.infer<typeof category>;
export type Catalog = {
  categories: Category[];
  eggs: Egg[];
  settings: z.infer<typeof settings>;
};
export type Member = {
  id: string;
  name: string;
  admin: number;
  disabled: number;
};
export type Mine = { user: Member | null; lights: Record<string, number> };
export type Panel = Catalog & {
  users: (Member & { total: number })[];
  lights: { uid: string; egg: string; created: number }[];
  reports: {
    uid: string;
    egg: string;
    note: string;
    done: number;
    name: string;
    title: string;
  }[];
  logs: { name: string; action: string; created: number }[];
  stores: string[];
};
export type PageInfo = {
  page: number;
  size: number;
  pages: number;
  total: number;
};
export type Feed = Omit<Catalog, "categories"> & {
  categories: (Category & { total: number; lit: number })[];
  user: Member | null;
  info: PageInfo;
};
export type PanelPage = Panel & {
  section: string;
  info: PageInfo;
  stats: {
    eggs: number;
    categories: number;
    users: number;
    lights: number;
    pending: number;
  };
};
