import { PublishDialog } from './publish-dialog.tsx';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Results, loadCatalog, type Catalog } from './editor-results.tsx';

function Home() {
  const [data, update] = useState<Catalog>(() =>
    JSON.parse(document.getElementById('data')!.textContent!),
  );
  return (
    <main className="reviewing">
      <header>
        <div className="logo">
          {data.logo && <img src="/brand.png" width="36" height="36" alt="" />}SESTID <em>X</em>
        </div>
        成片与发布
        <PublishDialog />
      </header>
      <Results
        catalog={data.catalog}
        refresh={async () => {
          const next = await loadCatalog();
          update((old) => ({ ...old, ...next }));
        }}
        onEdit={(id) => {
          location.href = '/?job=' + encodeURIComponent(id);
        }}
      />
    </main>
  );
}
createRoot(document.getElementById('app')!).render(<Home />);
