-- O endereço privado do original é exibido exclusivamente para a direção.
alter table public.diario_materiais add column origem text
  check (origem is null or origem like 'https://chatgpt.com/library?file_id=%');
