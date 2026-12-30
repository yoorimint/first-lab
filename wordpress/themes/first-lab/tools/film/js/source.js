// 넣은 파일 열기: 동영상·사진·음악
import { media } from '../../video/js/libs.js';
import { openMovie, UNREADABLE } from '../../video/js/movie.js';
import { canvasOf, openPhoto } from '../../shrink/js/open.js';

const PHOTO = 1920; // 사진의 긴 쪽. 더 커도 영상에서는 차이가 없음
const isPhoto = ({ type, name }) => /^image\//.test(type) || /\.(jpe?g|png|webp|gif|bmp|hei[cf]|avif)$/i.test(name);
export const isSound = ({ type, name }) => /^audio\//.test(type) || /\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(name);

/** 파일 → { kind, file, name, width, height, seconds, movie | picture, url } */
export async function openSource(file) {
  if (!file.size) throw new Error('빈 파일이에요');
  const name = file.name.replace(/\.[^.]+$/, '') || '장면';
  if (isPhoto(file)) {
    const { canvas } = await openPhoto(file);
    const scale = Math.min(1, PHOTO / Math.max(canvas.width, canvas.height));
    const picture = canvasOf(canvas.width * scale, canvas.height * scale);
    picture.getContext('2d').drawImage(canvas, 0, 0, picture.width, picture.height);
    canvas.width = 0;
    return { kind: 'photo', file, name, picture, width: picture.width, height: picture.height };
  }
  if (!/^video\//.test(file.type) && !/\.(mp4|mov|m4v|webm|mkv|avi|ts|mts|3gp)$/i.test(file.name)) throw new Error('영상이나 사진이 아니에요');
  const movie = await openMovie(file);
  if (!movie.readable) throw new Error(UNREADABLE);
  if (!(movie.seconds > 0.1)) throw new Error('너무 짧은 영상이에요');
  return { kind: 'video', file, name, movie, width: movie.width, height: movie.height, seconds: movie.seconds, url: URL.createObjectURL(file) };
}

/** 배경 음악 (영상에서 소리만 써도 됨) → { kind: 'sound', file, name, track, start, seconds, url } */
export async function openMusic(file) {
  const { ALL_FORMATS, BlobSource, Input } = await media();
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  const track = await input.getPrimaryAudioTrack().catch(() => null);
  if (!track || !(await track.canDecode())) throw new Error('읽을 수 없는 음악이에요. MP3, M4A, WAV 파일을 골라 주세요');
  const start = Math.max(0, await track.getFirstTimestamp());
  return { kind: 'sound', file, name: file.name.replace(/\.[^.]+$/, ''), track, start, seconds: (await track.computeDuration()) - start, url: URL.createObjectURL(file) };
}
export const closeSource = (one) => { if (one?.url) URL.revokeObjectURL(one.url); };
