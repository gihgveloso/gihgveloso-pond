import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource/caveat/400.css';
import '../styles.css';
import './simple.css';
import { hookLinks, wipeArrive } from './transition';

wipeArrive();
dispatchEvent(new Event('pond:ready'));
hookLinks(document);
