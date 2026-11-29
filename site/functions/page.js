// /page — це лише шаблон для інформаційних сторінок; напряму він не відкривається
export const onRequestGet = () => new Response('Not found', { status: 404 });
