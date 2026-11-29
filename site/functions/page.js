// /page — це лише шаблон для інформаційних сторінок; напряму він не відкривається
export const onRequest = () => new Response('Not found', { status: 404 });
