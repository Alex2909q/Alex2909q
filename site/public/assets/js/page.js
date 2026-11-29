import { initPage } from './common.js';

initPage();
document.getElementById('year').textContent = new Date().getFullYear();
