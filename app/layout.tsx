import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Roblox Code Learn', description: 'Русская справочная база классов Roblox Engine' };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ru"><body><div className="shell"><header className="topbar"><a className="brand" href="/"><span className="brand-mark">R</span><span>Roblox <span className="orange">Code Learn</span></span></a><nav className="nav"><a href="/">Классы</a><a href="https://create.roblox.com/docs/reference/engine/llms.txt">Источник данных ↗</a></nav></header>{children}<footer className="footer"><span>Русская база Roblox Engine API</span><a href="https://create.roblox.com/docs/reference/engine/llms.txt">Официальный индекс Roblox →</a></footer></div></body></html>;
}
