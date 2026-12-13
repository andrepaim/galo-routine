import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// navigator.vibrate mock
Object.defineProperty(navigator, 'vibrate', { value: vi.fn(), writable: true });
