//! ALZ·EGG 압축을 브라우저에서 푸는 얇은 껍데기. 푸는 일은 unalz·unegg (MIT)가 함.
//! 읽기·쓰기는 자바스크립트가 맡아서 (read·write) 큰 파일도 통째로 메모리에 올리지 않음.
use std::io::{Error, ErrorKind, Read, Result as IoResult, Seek, SeekFrom, Write};
use std::cell::RefCell;

#[link(wasm_import_module = "js")]
extern "C" {
    /// 압축 파일의 pos 자리부터 len 글자를 to 에 채우고, 채운 만큼을 돌려줌 (-1: 못 읽음)
    fn read(pos: f64, to: *mut u8, len: usize) -> i32;
    /// 풀린 조각을 넘김. 0 이 아니면 그만
    fn write(from: *const u8, len: usize) -> i32;
    /// 이제부터 넘어오는 것은 이 번호의 파일 (솔리드 압축을 한 번에 풀 때)
    fn begin(index: u32);
}

struct Source { pos: u64, size: u64 }
impl Read for Source {
    fn read(&mut self, buf: &mut [u8]) -> IoResult<usize> {
        let want = (self.size.saturating_sub(self.pos)).min(buf.len() as u64) as usize;
        if want == 0 { return Ok(0); }
        let got = unsafe { read(self.pos as f64, buf.as_mut_ptr(), want) };
        if got < 0 { return Err(Error::new(ErrorKind::Other, "read")); }
        self.pos += got as u64;
        Ok(got as usize)
    }
}
impl Seek for Source {
    fn seek(&mut self, to: SeekFrom) -> IoResult<u64> {
        let pos = match to { SeekFrom::Start(p) => Some(p), SeekFrom::Current(d) => self.pos.checked_add_signed(d), SeekFrom::End(d) => self.size.checked_add_signed(d) };
        self.pos = pos.ok_or_else(|| Error::new(ErrorKind::InvalidInput, "seek"))?;
        Ok(self.pos)
    }
}

struct Sink;
impl Write for Sink {
    fn write(&mut self, buf: &[u8]) -> IoResult<usize> {
        if unsafe { write(buf.as_ptr(), buf.len()) } != 0 { return Err(Error::new(ErrorKind::Other, "stop")); }
        Ok(buf.len())
    }
    fn flush(&mut self) -> IoResult<()> { Ok(()) }
}

type Buffered = std::io::BufReader<Source>;
enum Archive { Alz(unalz::AlzArchive), Egg(unegg::EggArchive<Buffered>) }
thread_local! {
    static OPEN: RefCell<Option<Archive>> = const { RefCell::new(None) };
    static ANSWER: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

/// 마지막 답(글)의 자리와 길이. 목록이나 잘못된 까닭
#[no_mangle] pub extern "C" fn answer_at() -> *const u8 { ANSWER.with(|a| a.borrow().as_ptr()) }
#[no_mangle] pub extern "C" fn answer_size() -> usize { ANSWER.with(|a| a.borrow().len()) }
fn answer(text: String) { ANSWER.with(|a| *a.borrow_mut() = text.into_bytes()); }
fn done<E: std::fmt::Debug>(result: Result<(), E>) -> i32 {
    match result { Ok(()) => 0, Err(e) => { answer(format!("{e:?}")); 1 } }
}

/// 비밀번호를 적어 넣을 자리 (다 쓰면 다음 부름에서 사라짐)
#[no_mangle] pub extern "C" fn room(len: usize) -> *mut u8 { let mut v = vec![0u8; len]; let p = v.as_mut_ptr(); std::mem::forget(v); p }
fn word(at: *mut u8, len: usize) -> Option<String> {
    if at.is_null() || len == 0 { return None; }
    String::from_utf8(unsafe { Vec::from_raw_parts(at, len, len) }).ok()
}

fn seconds(time: Option<std::time::SystemTime>) -> f64 {
    time.and_then(|t| t.duration_since(std::time::SystemTime::UNIX_EPOCH).ok()).map_or(0.0, |d| d.as_secs_f64())
}
/// 한 줄에 하나: 폴더인지 \t 잠겼는지 \t 크기 \t 시각(초) \t 이름 (이름에는 조종 글자가 없음)
fn line(folder: bool, locked: bool, size: u64, time: f64, name: &str) -> String {
    format!("{}\t{}\t{}\t{}\t{}", folder as u8, locked as u8, size, time, name.replace(['\n', '\t'], " "))
}

/// kind 0 은 ALZ, 1 은 EGG. 첫 줄은 'solid' 또는 'cut'(끝이 잘림) 또는 빈 줄, 그 뒤로 목록
#[no_mangle] pub extern "C" fn open(kind: u32, size: f64) -> i32 {
    let source = std::io::BufReader::with_capacity(1 << 16, Source { pos: 0, size: size as u64 });
    let opened = if kind == 0 { unalz::AlzArchive::from_reader(source).map(Archive::Alz).map_err(|e| format!("{e:?}")) }
        else { unegg::EggArchive::open(source).map(Archive::Egg).map_err(|e| format!("{e:?}")) };
    let archive = match opened { Ok(a) => a, Err(e) => { answer(e); return 1; } };
    let mut lines = Vec::new();
    match &archive {
        Archive::Alz(a) => {
            // ALZ 의 시각은 시간대 없는 만든 곳 시각: 달력 글자 그대로 넘김
            lines.push(if a.truncated { "cut".into() } else { String::new() });
            for e in &a.entries { lines.push(format!("{}\t{}\t{}\t{}\t{}", e.is_directory() as u8, e.is_encrypted() as u8, e.uncompressed_size, dos(e.file_time_date), e.file_name.replace(['\n', '\t'], " "))); }
        }
        Archive::Egg(a) => {
            lines.push(if a.is_solid { "solid".into() } else { String::new() });
            for e in &a.entries { lines.push(line(e.is_directory(), e.is_encrypted(), e.uncompressed_size, seconds(e.modified_time()), &e.file_name)); }
        }
    }
    answer(lines.join("\n"));
    OPEN.with(|o| *o.borrow_mut() = Some(archive));
    0
}
fn dos(t: u32) -> String {
    format!("{:04}-{:02}-{:02}T{:02}:{:02}:{:02}", 1980 + (t >> 25), (t >> 21) & 15, (t >> 16) & 31, (t >> 11) & 31, (t >> 5) & 63, (t & 31) * 2)
}

fn with<T>(work: impl FnOnce(&mut Archive) -> T) -> T { OPEN.with(|o| work(o.borrow_mut().as_mut().expect("open first"))) }

/// 하나 풀기. 내용은 write 로 나감
#[no_mangle] pub extern "C" fn extract(index: usize, at: *mut u8, len: usize) -> i32 {
    let password = word(at, len);
    with(|archive| match archive {
        Archive::Alz(a) => done(a.extract_to(index, &mut Sink, password.as_deref())),
        Archive::Egg(a) => done(a.extract_to(index, &mut Sink, password.as_deref())),
    })
}

/// 솔리드 EGG 를 처음부터 끝까지 한 번에 (하나씩 풀면 그때마다 처음부터라 느림). 파일마다 begin 을 부름
#[no_mangle] pub extern "C" fn extract_solid(at: *mut u8, len: usize) -> i32 {
    let password = word(at, len);
    with(|archive| match archive {
        Archive::Egg(a) => {
            let files: Vec<u32> = a.entries.iter().enumerate().filter(|(_, e)| !e.is_directory()).map(|(i, _)| i as u32).collect();
            let mut next = files.into_iter();
            done(a.extract_with(password.as_deref(), |_| { if let Some(i) = next.next() { unsafe { begin(i) }; } Ok(Some(Box::new(Sink))) }))
        }
        Archive::Alz(_) => 1,
    })
}
