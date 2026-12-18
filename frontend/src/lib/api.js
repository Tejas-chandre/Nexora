import { http } from '../services/api';

export const api = {
  get: http.get,
  post: http.post,
  postForm: http.postForm,
  patch: http.patch,
  del: http.del,
  stream: http.stream,
};
