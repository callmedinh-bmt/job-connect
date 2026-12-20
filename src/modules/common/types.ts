export interface Page<T> { items: T[]; nextCursor: string | null }
/** Ngữ cảnh thời gian: test truyền `now` cố định; production dùng giờ server. */
export interface Clock { now?: Date }
