/**
 * Iteradores sobre los cuatro modelos de paginación (§2.6). El SDK no disfraza la paginación:
 * `list*` devuelve la página tal cual; `listAll*` recorre todas.
 */

/** `page` + `limit`/`page_size` → `{items, total, <limit>}`. Para cuando `page × tamaño ≥ total`. */
export async function* paginateByPage<T>(
  fetchPage: (
    page: number,
    size: number,
  ) => Promise<{ items: T[]; total: number; size?: number }>,
  size: number,
  startPage = 1,
): AsyncGenerator<T, void, undefined> {
  for (let page = startPage; ; page++) {
    const res = await fetchPage(page, size);
    for (const item of res.items) yield item;
    // El servidor puede acotar el tamaño pedido: manda el que devolvió.
    const effective = res.size && res.size > 0 ? res.size : size;
    if (res.items.length === 0 || page * effective >= res.total) return;
  }
}

/** `limit` + `offset` → `{<lista>, total}`. Para cuando `offset + len ≥ total`. */
export async function* paginateByOffset<T>(
  fetchPage: (offset: number) => Promise<{ items: T[]; total: number }>,
  startOffset = 0,
): AsyncGenerator<T, void, undefined> {
  let offset = startOffset;
  for (;;) {
    const res = await fetchPage(offset);
    for (const item of res.items) yield item;
    offset += res.items.length;
    if (res.items.length === 0 || offset >= res.total) return;
  }
}

/** `cursor` → `{<lista>, next_cursor}`. Para cuando `next_cursor` es `null`. */
export async function* paginateByCursor<T>(
  fetchPage: (cursor: string | undefined) => Promise<{ items: T[]; next: string | null | undefined }>,
  startCursor?: string,
): AsyncGenerator<T, void, undefined> {
  let cursor = startCursor;
  for (;;) {
    const res = await fetchPage(cursor);
    for (const item of res.items) yield item;
    // Un cursor repetido no avanza: se corta para no dar vueltas.
    if (!res.next || res.next === cursor) return;
    cursor = res.next;
  }
}
