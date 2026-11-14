import data from '../../../data/classes.json';
import { notFound } from 'next/navigation';
import { EntryList, type Entry } from './entry-list';
import { highlightLuau } from './code-highlight';

type ClassData = {
  name: string;
  url: string;
  available: boolean;
  summary: string;
  inherits: string[];
  abstract: boolean;
  properties: Entry[];
  methods: Entry[];
  events: Entry[];
  examples: { title: string; code: string }[];
  error?: string;
};

const classes = (data.classes ?? []) as ClassData[];

export function generateStaticParams() {
  return classes.map((item) => ({ name: item.name }));
}

export const dynamicParams = false;

export default async function ClassPage({ params }: { params: { name: string } }) {
  const item = classes.find((entry) => entry.name === params.name);
  if (!item) notFound();

  return (
    <main className="main page">
      <a className="crumb" href="/">
        ← Все классы
      </a>

      <section className="class-hero">
        <div className="eyebrow">
          Класс Roblox Engine {item.abstract && '· Абстрактный'}
        </div>
        <h1>{item.name}</h1>
        {item.available ? (
          <p className="hero-summary">
            {item.summary || 'Описание класса доступно в официальной документации Roblox.'}
          </p>
        ) : (
          <div className="notice">
            Документация временно недоступна. Попробуйте обновить данные позже.
          </div>
        )}
        {item.inherits.length > 0 && (
          <div className="inheritance">
            <span>Наследует:</span>
            {item.inherits.map((parent) => (
              <a key={parent} href={'/classes/' + parent}>
                {parent}
              </a>
            ))}
          </div>
        )}
      </section>

      <div className="tabs">
        <a className="tab active" href="#properties">
          Свойства <span className="tab-count">{item.properties.length}</span>
        </a>
        <a className="tab" href="#methods">
          Методы <span className="tab-count">{item.methods.length}</span>
        </a>
        <a className="tab" href="#events">
          События <span className="tab-count">{item.events.length}</span>
        </a>
        <a className="tab" href="#examples">
          Примеры <span className="tab-count">{item.examples.length}</span>
        </a>
      </div>

      <section id="properties" className="section-block">
        <div className="section-title-wrap">
          <h2>Свойства</h2>
          <span className="section-count">{item.properties.length}</span>
        </div>
        <EntryList items={item.properties} />
      </section>

      <section id="methods" className="section-block">
        <div className="section-title-wrap">
          <h2>Методы</h2>
          <span className="section-count">{item.methods.length}</span>
        </div>
        <EntryList items={item.methods} />
      </section>

      <section id="events" className="section-block">
        <div className="section-title-wrap">
          <h2>События</h2>
          <span className="section-count">{item.events.length}</span>
        </div>
        <EntryList items={item.events} />
      </section>

      {item.examples.length > 0 && (
        <section id="examples" className="section-block">
          <div className="section-title-wrap">
            <h2>Примеры</h2>
            <span className="section-count">{item.examples.length}</span>
          </div>
          <div className="examples-list">
            {item.examples.map((example) => (
              <article className="example-card" key={example.title}>
                <div className="example-title">{example.title}</div>
                <pre className="code-block">
                  <code dangerouslySetInnerHTML={{ __html: highlightLuau(example.code) }} />
                </pre>
              </article>
            ))}
          </div>
        </section>
      )}

      <div className="official-link-wrap">
        <a className="button-secondary" href={item.url} target="_blank" rel="noopener noreferrer">
          Официальная документация Roblox →
        </a>
      </div>
    </main>
  );
}
