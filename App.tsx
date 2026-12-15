import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Login from './app/page';
import { LayoutApp } from '@/components/LayoutApp';
import Contratos from './app/contratos/page';
import Faturamentos from './app/faturamentos/page';
import Reajustes from './app/reajustes/page';

/** Uma rota por tela */
export const App: React.FC = () => (
  <Routes>
    <Route path="/" element={<Login />} />
    <Route element={<LayoutApp />}>
      <Route path="/contratos" element={<Contratos />} />
      <Route path="/faturamentos" element={<Faturamentos />} />
      <Route path="/reajustes" element={<Reajustes />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
);
