import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// Allow cold React.lazy route chunks to transform cleanly under parallel Vitest runs.
configure({ asyncUtilTimeout: 4000 });
