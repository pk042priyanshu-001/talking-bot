// The libraries ask huggingface.co for models; answer from ./models on this computer instead.
const real = self.fetch.bind(self);
self.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input.url ?? String(input);
  const m = /^https:\/\/huggingface\.co\/(.+?)\/resolve\/[^/]+\/(.+)$/.exec(url);
  return m ? real(`/models/${m[1]}/${m[2]}`, init) : real(input, init);
};
