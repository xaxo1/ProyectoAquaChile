import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => cleanup());
// El tutorial se abre solo la primera vez; en las pruebas se da por visto salvo en las suyas propias
beforeEach(() => {
  localStorage.setItem('aquachile:tutorial:v1:1', 'visto');
  localStorage.setItem('aquachile:tutorial:v1:2', 'visto');
});
