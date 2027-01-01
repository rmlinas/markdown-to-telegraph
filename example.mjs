import { markdownToNodes } from './index.mjs';
console.log(JSON.stringify(markdownToNodes('# Field notes\n\n- **Oak**\n- Maple'), null, 2));
