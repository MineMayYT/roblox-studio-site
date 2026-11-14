'use client';
import { useState } from 'react';
import data from '../data/classes.json';

type ClassData = { name: string; summary: string; available: boolean; abstract: boolean; inherits: string[] };
export default function Home() {
  const classes = (data.classes ?? []) as ClassData[];
  const [query, setQuery] = useState('');
  const filtered = classes.filter((item) => (item.name + ' ' + item.summary).toLowerCase().includes(query.toLowerCase()));
  return <main className="main"><section className="hero"><div className="eyebrow">Справочник Roblox Engine API</div><h1>Учись создавать<br /><span className="orange">в Roblox.</span></h1><p>Понятная русская база классов Roblox. Имена идентификаторов сохраняются как в Luau, а описания и примеры помогают быстрее перейти от идеи к коду.</p><div className="search"><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Поиск по классам, например Sound или звук" aria-label="Поиск по классам" /><button className="button" onClick={() => document.getElementById('classes')?.scrollIntoView({ behavior: 'smooth' })}>Найти класс</button></div></section><section id="classes"><div className="section-head"><h2>Классы Roblox</h2><span className="muted">{filtered.length} из {classes.length}</span></div><div className="grid">{filtered.map((item) => <a className="card" key={item.name} href={'/classes/' + item.name}><div className="card-top"><span className="identifier">{item.name}</span>{item.abstract && <span className="tag">абстрактный</span>}</div><p>{item.available ? item.summary || 'Описание загружено из официальной документации.' : 'Документация временно недоступна.'}</p></a>)}</div></section></main>;
}
