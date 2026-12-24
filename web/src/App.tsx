import { Route, Routes } from 'react-router-dom';

function HomePlaceholder() {
  return (
    <main className="container">
      <h1>Catraca</h1>
      <p>Ambiente base operacional. Features serão entregues nas Waves 1 a 5.</p>
    </main>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="*" element={<HomePlaceholder />} />
    </Routes>
  );
}
