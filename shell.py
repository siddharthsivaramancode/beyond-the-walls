"""Windows side of the Beyond the Walls desktop.

serve.mjs starts this and talks to it in JSON lines over stdin/stdout. It places the
desktop and taskbar windows, lists and launches apps, and reads the music level.
The Windows taskbar is only hidden, never changed, and is shown again whenever this
stops: on quit, on Ctrl+Alt+W, or when serve.mjs goes away.

    python shell.py            normal use, started by serve.mjs
    python shell.py --restore  just bring the Windows taskbar back
"""
import base64, ctypes as C, io, json, os, queue, re, subprocess, sys, tempfile, threading, time
from ctypes import wintypes as W

u, k, g = C.WinDLL('user32', use_last_error=True), C.WinDLL('kernel32', use_last_error=True), C.WinDLL('gdi32')
dwm, shell32, ole = C.WinDLL('dwmapi'), C.WinDLL('shell32'), C.WinDLL('ole32')
P = C.c_void_p
WNDENUM = C.WINFUNCTYPE(W.BOOL, W.HWND, W.LPARAM)

def sig(f, res, *args):
    f.restype, f.argtypes = res, args
    return f

sig(u.FindWindowExW, W.HWND, W.HWND, W.HWND, W.LPCWSTR, W.LPCWSTR)
sig(u.ShowWindow, W.BOOL, W.HWND, C.c_int)
sig(u.EnumWindows, W.BOOL, WNDENUM, W.LPARAM)
sig(u.EnumChildWindows, W.BOOL, W.HWND, WNDENUM, W.LPARAM)
sig(u.GetWindowTextW, C.c_int, W.HWND, W.LPWSTR, C.c_int)
sig(u.GetClassNameW, C.c_int, W.HWND, W.LPWSTR, C.c_int)
sig(u.GetWindowThreadProcessId, W.DWORD, W.HWND, P)
sig(u.GetWindowRect, W.BOOL, W.HWND, P)
sig(u.SetWindowPos, W.BOOL, W.HWND, W.HWND, C.c_int, C.c_int, C.c_int, C.c_int, W.UINT)
sig(u.GetWindowLongPtrW, C.c_ssize_t, W.HWND, C.c_int)
sig(u.SetWindowLongPtrW, C.c_ssize_t, W.HWND, C.c_int, C.c_ssize_t)
sig(u.SetLayeredWindowAttributes, W.BOOL, W.HWND, C.c_uint32, C.c_ubyte, C.c_uint32)
sig(u.GetWindow, W.HWND, W.HWND, W.UINT)
sig(u.IsWindowVisible, W.BOOL, W.HWND)
sig(u.IsWindow, W.BOOL, W.HWND)
sig(u.IsIconic, W.BOOL, W.HWND)
sig(u.IsZoomed, W.BOOL, W.HWND)
sig(u.GetForegroundWindow, W.HWND)
sig(u.GetCursorPos, W.BOOL, P)
sig(u.GetAsyncKeyState, C.c_short, C.c_int)
sig(u.GetSystemMetrics, C.c_int, C.c_int)
sig(u.SetForegroundWindow, W.BOOL, W.HWND)
sig(u.BringWindowToTop, W.BOOL, W.HWND)
sig(u.ShowWindowAsync, W.BOOL, W.HWND, C.c_int)
sig(u.IsHungAppWindow, W.BOOL, W.HWND)
sig(u.AttachThreadInput, W.BOOL, W.DWORD, W.DWORD, W.BOOL)
sig(u.SwitchToThisWindow, None, W.HWND, W.BOOL)
sig(u.PostMessageW, W.BOOL, W.HWND, W.UINT, W.WPARAM, W.LPARAM)
sig(u.MonitorFromWindow, P, W.HWND, W.DWORD)
sig(u.GetMonitorInfoW, W.BOOL, P, P)
sig(u.GetDpiForSystem, W.UINT)
sig(u.SetProcessDpiAwarenessContext, W.BOOL, P)
sig(u.RegisterHotKey, W.BOOL, W.HWND, C.c_int, W.UINT, W.UINT)
sig(u.PeekMessageW, W.BOOL, P, W.HWND, W.UINT, W.UINT, W.UINT)
sig(u.GetDC, W.HDC, W.HWND)
sig(u.ReleaseDC, C.c_int, W.HWND, W.HDC)

sig(g.DeleteObject, W.BOOL, P)
sig(g.GetObjectW, C.c_int, P, C.c_int, P)
sig(g.GetDIBits, C.c_int, W.HDC, P, W.UINT, W.UINT, P, P, W.UINT)
sig(dwm.DwmGetWindowAttribute, C.c_long, W.HWND, W.DWORD, P, W.DWORD)
sig(dwm.DwmSetWindowAttribute, C.c_long, W.HWND, W.DWORD, P, W.DWORD)
sig(k.OpenProcess, W.HANDLE, W.DWORD, W.BOOL, W.DWORD)
sig(k.CloseHandle, W.BOOL, W.HANDLE)
sig(k.QueryFullProcessImageNameW, W.BOOL, W.HANDLE, W.DWORD, W.LPWSTR, P)
sig(shell32.SHCreateItemFromParsingName, C.c_long, W.LPCWSTR, P, P, P)
sig(shell32.SHGetPropertyStoreForWindow, C.c_long, W.HWND, P, P)
sig(ole.CoInitializeEx, C.c_long, P, W.DWORD)
sig(ole.CoCreateInstance, C.c_long, P, P, W.DWORD, P, P)
sig(ole.PropVariantClear, C.c_long, P)
sig(ole.CoTaskMemFree, None, P)

ROOT = os.path.dirname(os.path.abspath(__file__))
BASE = 'http://localhost:8737'
DESK, BAR = 'Crew Desktop', 'Crew Bar'
PATHS = {DESK: '/crew-v2.html?shell', BAR: '/bar.html'}
BOTTOM, TOPMOST = W.HWND(1), W.HWND(-1)
TALKERS = ('msedge.exe', 'chrome.exe', 'claude.exe')   # these reuse a window that is already open
NOMOVE = 0x1 | 0x2 | 0x10                        # no size, no move, no activate
FAKE = '--fake' in sys.argv
TEST = FAKE or '--test' in sys.argv
lock = threading.Lock()


WINEVENTPROC = C.WINFUNCTYPE(None, P, W.DWORD, W.HWND, C.c_long, C.c_long, W.DWORD, W.DWORD)
sig(u.SetWinEventHook, P, W.UINT, W.UINT, P, WINEVENTPROC, W.DWORD, W.DWORD, W.UINT)
sig(u.GetMessageW, C.c_int, P, W.HWND, W.UINT, W.UINT)


def emit(**data):
    with lock:
        sys.stdout.write(json.dumps(data) + '\n')
        sys.stdout.flush()


# ---- Windows taskbar ---------------------------------------------------------

def taskbars():
    for cls in ('Shell_TrayWnd', 'Shell_SecondaryTrayWnd'):
        h = None
        while h := u.FindWindowExW(None, h, cls, None):
            yield h


def windows_bar(show):
    if TEST:
        return
    for h in taskbars():
        if bool(u.IsWindowVisible(h)) != show:
            u.ShowWindow(h, 8 if show else 0)    # show without activating, or hide


# ---- COM basics --------------------------------------------------------------

class GUID(C.Structure):
    _fields_ = [('a', C.c_uint32), ('b', C.c_uint16), ('c', C.c_uint16), ('d', C.c_ubyte * 8)]

    def __init__(self, text):
        p = text.split('-')
        super().__init__(int(p[0], 16), int(p[1], 16), int(p[2], 16), (C.c_ubyte * 8)(*bytes.fromhex(p[3] + p[4])))


def call(obj, index, *args, types=()):
    """Calls method number `index` on a COM object and raises if it fails."""
    table = C.cast(obj, C.POINTER(C.POINTER(P))).contents
    hr = C.WINFUNCTYPE(C.c_long, P, *types)(table[index])(obj, *args)
    if hr < 0:
        raise OSError(f'COM call {index} failed: {hr & 0xffffffff:#x}')
    return hr


def release(obj):
    if obj:
        table = C.cast(obj, C.POINTER(C.POINTER(P))).contents
        C.WINFUNCTYPE(C.c_ulong, P)(table[2])(obj)


# ---- Windows list ------------------------------------------------------------

def text_of(f, h):
    b = C.create_unicode_buffer(300)
    f(h, b, 300)
    return b.value


def pid_of(h):
    p = W.DWORD()
    u.GetWindowThreadProcessId(h, C.byref(p))
    return p.value


exes = {}

def path_of(h):
    pid = pid_of(h)
    if pid not in exes:
        if len(exes) > 300:
            exes.clear()
        name, ph = '', k.OpenProcess(0x1000, False, pid)
        if ph:
            b, n = C.create_unicode_buffer(600), W.DWORD(600)
            if k.QueryFullProcessImageNameW(ph, 0, b, C.byref(n)):
                name = b.value
            k.CloseHandle(ph)
        exes[pid] = name
    return exes[pid]


def exe_of(h):
    return os.path.basename(path_of(h)).lower()


class PROPVARIANT(C.Structure):
    _fields_ = [('vt', C.c_ushort), ('r', C.c_ushort * 3), ('p', P), ('q', P)]


class PROPKEY(C.Structure):
    _fields_ = [('id', GUID), ('pid', C.c_uint32)]


IPROPSTORE = GUID('886d8eeb-8cf2-4446-8d02-cdba1dbdcf99')
APP_ID = PROPKEY(GUID('9f4c2855-9f79-4b39-a8d0-e1d42de1d5f3'), 5)
aumids = {}

def aumid_of(h):
    """The app a window belongs to. It tells Gmail's window apart from Chrome's."""
    if h not in aumids:
        if len(aumids) > 400:
            aumids.clear()
        out, store, v = '', P(), PROPVARIANT()
        if shell32.SHGetPropertyStoreForWindow(h, C.byref(IPROPSTORE), C.byref(store)) >= 0 and store:
            try:
                call(store, 5, C.byref(APP_ID), C.byref(v), types=(P, P))
                if v.vt == 31 and v.p:
                    out = C.wstring_at(v.p)
                ole.PropVariantClear(C.byref(v))
            except OSError:
                pass
            release(store)
        aumids[h] = out
    return aumids[h]


def is_app(h):
    if not u.IsWindowVisible(h) or u.GetWindow(h, 4):
        return False
    ex = u.GetWindowLongPtrW(h, -20)
    if ex & 0x80 or (ex & 0x08000000 and not ex & 0x40000):
        return False
    cloaked = W.DWORD()
    dwm.DwmGetWindowAttribute(h, 14, C.byref(cloaked), 4)
    return not cloaked.value


def bring(h):
    """Puts a window in front. This PC only lets the program that had the last key press do that,
    so press a key that does nothing first."""
    if u.IsIconic(h):
        u.ShowWindowAsync(h, 9)
    u.keybd_event(0xE8, 0, 0, 0)
    u.keybd_event(0xE8, 0, 2, 0)
    if not u.SetForegroundWindow(h) or u.GetForegroundWindow() != h:
        u.SwitchToThisWindow(h, True)


def app_windows(skip):
    found, front = [], u.GetForegroundWindow()

    @WNDENUM
    def each(h, _):
        if h in skip or not is_app(h):
            return True
        title, cls = text_of(u.GetWindowTextW, h), text_of(u.GetClassNameW, h)
        if title and cls not in ('Progman', 'WorkerW', 'Windows.UI.Core.CoreWindow'):
            found.append({'h': h, 'title': title[:120], 'exe': exe_of(h), 'path': path_of(h), 'app': aumid_of(h),
                          'active': h == front, 'min': bool(u.IsIconic(h)), 'big': bool(u.IsZoomed(h))})
        return True

    u.EnumWindows(each, 0)
    return sorted(found, key=lambda w: w['h'])


# ---- Our two windows ---------------------------------------------------------

class MONITORINFO(C.Structure):
    _fields_ = [('size', W.DWORD), ('full', W.RECT), ('work', W.RECT), ('flags', W.DWORD)]


def screen():
    info = MONITORINFO(size=C.sizeof(MONITORINFO))
    u.GetMonitorInfoW(u.MonitorFromWindow(None, 1), C.byref(info))
    return info


def rect(h):
    r = W.RECT()
    u.GetWindowRect(h, C.byref(r))
    return r


def inside(h):
    """How big the page inside an Edge window really is."""
    found = []

    @WNDENUM
    def each(k, _):
        if text_of(u.GetClassNameW, k) == 'Chrome_RenderWidgetHostHWND':
            r = rect(k)
            found.append((r.right - r.left, r.bottom - r.top))
        return True

    u.EnumChildWindows(h, each, 0)
    return found[0] if found else None


def find_ours():
    out = {}

    @WNDENUM
    def each(h, _):
        if text_of(u.GetClassNameW, h) == 'Chrome_WidgetWin_1' and exe_of(h) == 'msedge.exe':
            t = text_of(u.GetWindowTextW, h)
            for name in (DESK, BAR):
                if t == name or t.startswith(name + ' '):
                    out[name] = h
        return True

    u.EnumWindows(each, 0)
    return out


class Ours:
    """One of our Edge windows. It stays see-through until its title bar is gone and it is in place."""

    def __init__(self, h, area, after, path):
        self.h, self.area, self.after, self.path, self.bare, self.asked, self.placed, self.seen, self.paint = h, area, after, path, False, 0, 0, False, None
        self.held = False                        # you are dragging it
        self.quiet(after is TOPMOST)
        u.SetWindowLongPtrW(h, -20, (u.GetWindowLongPtrW(h, -20) | 0x80 | 0x80000) & ~0x40000)   # not in Alt+Tab
        u.SetLayeredWindowAttributes(h, 0, 0, 2)
        dwm.DwmSetWindowAttribute(h, 3, C.byref(C.c_int(1)), 4)                                  # no show/hide fade
        dwm.DwmSetWindowAttribute(h, 33, C.byref(C.c_int(2 if after is TOPMOST else 1)), 4)      # round the dock's corners
        dwm.DwmSetWindowAttribute(h, 34, C.byref(C.c_uint32(0xFFFFFFFE)), 4)                     # no outline

    def quiet(self, on):
        """Clicking the dock shouldn't take the keyboard from your app. Its menus do need it, for typing."""
        ex = u.GetWindowLongPtrW(self.h, -20)
        if bool(ex & 0x08000000) != on:
            u.SetWindowLongPtrW(self.h, -20, ex ^ 0x08000000)
            return True
        return False

    def drag(self, grip, left, right, scale):
        """Follows the mouse once per screen refresh until you let go, then eases into place."""
        _, y, w, h = self.area
        button, at, told = (2 if u.GetSystemMetrics(23) else 1), W.POINT(), 0
        x = goal = float(rect(self.h).left)
        middle = (left + right - w) / 2
        try:
            while u.IsWindow(self.h):
                down = u.GetAsyncKeyState(button) & 0x8000
                if down:
                    u.GetCursorPos(C.byref(at))
                    goal = min(max(at.x - grip, left + 5), right - w - 5)
                elif abs(goal - middle) < 24 * scale:
                    goal = middle
                x += (goal - x) * (1 if down else .34)
                if not down and abs(goal - x) < .6:
                    x = goal
                self.area = (round(x), y, w, h)
                u.SetWindowPos(self.h, None, round(x), y, 0, 0, 0x1 | 0x4 | 0x10 | 0x400)
                self.surface(rect(self.h))
                if not down and x == goal:
                    break
                if time.time() - told > .15:
                    told = time.time()
                    emit(event='dockat', x=round((x - left) / scale, 1))
                dwm.DwmFlush()                   # wait for the next screen refresh
        finally:
            self.held = False
            emit(event='docked', x=(self.area[0] - left) / scale)

    def fit(self):
        """Returns True once the window is bare, in place and visible."""
        now = time.time()
        if self.held:
            return self.seen
        if not self.bare:
            r, f = rect(self.h), screen().full
            if self.asked and (r.left, r.right) == (f.left, f.right) and r.bottom - r.top >= f.bottom - f.top - 2:
                self.bare = True                 # it just went full screen, so move it straight to its place
                if self.area is None:
                    u.SetWindowPos(self.h, None, -9000, 0, 1078, 58, 0x14 | 0x400)
        if not self.bare:
            if now - self.asked > 4:
                self.asked = now
                emit(event='bare', path=self.path)
            return False
        if self.area is None:
            return False
        r = rect(self.h)
        if (r.left, r.top, r.right - r.left, r.bottom - r.top) != tuple(self.area):
            u.SetWindowPos(self.h, self.after, *self.area, 0x10 | 0x400)
            self.placed = self.placed or now
            return self.seen
        if not self.surface(r):
            return self.seen
        if not self.seen:
            self.placed = self.placed or now
            if now - self.placed < .8:           # let the page draw itself first
                return False
            self.seen = True
            u.SetLayeredWindowAttributes(self.h, 0, 255, 2)
        return True

    def surface(self, r):
        """Edge paints on a surface inside the window. Moving the window quickly can leave that surface far
        off screen, which makes the dock look empty, so put it back in the window's corner."""
        if not self.paint or not u.IsWindow(self.paint):
            found = []

            @WNDENUM
            def each(h, _):
                if text_of(u.GetClassNameW, h) == 'Intermediate D3D Window':
                    found.append(h)
                return True

            u.EnumChildWindows(self.h, each, 0)
            self.paint = found[0] if found else None
        if not self.paint:
            return True
        p = rect(self.paint)
        if (p.left, p.top) == (r.left, r.top):
            return True
        u.SetWindowPos(self.paint, None, 0, 0, 0, 0, 0x1 | 0x4 | 0x10 | 0x4000)
        return False

    def keep(self):
        if self.after is not TOPMOST or not u.GetWindowLongPtrW(self.h, -20) & 8:
            u.SetWindowPos(self.h, self.after, 0, 0, 0, 0, NOMOVE)


# ---- Icons -------------------------------------------------------------------

class SIZE(C.Structure):
    _fields_ = [('x', C.c_long), ('y', C.c_long)]


class BITMAP(C.Structure):
    _fields_ = [('type', C.c_long), ('w', C.c_long), ('h', C.c_long), ('stride', C.c_long), ('planes', C.c_ushort), ('bits', C.c_ushort), ('data', P)]


class BMI(C.Structure):
    _fields_ = [('size', C.c_uint32), ('w', C.c_long), ('h', C.c_long), ('planes', C.c_ushort), ('bits', C.c_ushort),
                ('comp', C.c_uint32), ('img', C.c_uint32), ('xp', C.c_long), ('yp', C.c_long), ('used', C.c_uint32), ('imp', C.c_uint32), ('pal', C.c_uint32 * 4)]


IMAGEFACTORY = GUID('bcc18b79-ba16-442f-80c4-8a59c30c463b')

def icon(target, size=64):
    from PIL import Image
    item, bmp = P(), P()
    if shell32.SHCreateItemFromParsingName(target, None, C.byref(IMAGEFACTORY), C.byref(item)) < 0:
        return None
    try:
        call(item, 3, SIZE(size, size), 0x4, C.byref(bmp), types=(SIZE, C.c_int, P))
        b = BITMAP()
        g.GetObjectW(bmp, C.sizeof(b), C.byref(b))
        head = BMI(size=40, w=b.w, h=-abs(b.h), planes=1, bits=32)
        raw, dc = C.create_string_buffer(b.w * abs(b.h) * 4), u.GetDC(None)
        g.GetDIBits(dc, bmp, 0, abs(b.h), raw, C.byref(head), 0)
        u.ReleaseDC(None, dc)
        img = Image.frombuffer('RGBa', (b.w, abs(b.h)), raw.raw, 'raw', 'BGRa', 0, 1).convert('RGBA')
        out = io.BytesIO()
        img.save(out, 'PNG')
        return base64.b64encode(out.getvalue()).decode()
    except OSError:
        return None
    finally:
        if bmp:
            g.DeleteObject(bmp)
        release(item)


# ---- Music -------------------------------------------------------------------

def music():
    """Sends 32 levels, 24 times a second, for whatever the speakers are playing. Nothing is stored."""
    import numpy as np
    ole.CoInitializeEx(None, 0)
    n, bands = 2048, 32
    while True:
        enum = dev = client = cap = None
        try:
            enum, dev, client, cap, fmt = P(), P(), P(), P(), P()
            ole.CoCreateInstance(C.byref(GUID('bcde0395-e52f-467c-8e3d-c4579291692e')), None, 1, C.byref(GUID('a95664d2-9614-4f35-a746-de8db63617e6')), C.byref(enum))
            call(enum, 4, 0, 1, C.byref(dev), types=(C.c_int, C.c_int, P))
            call(dev, 3, C.byref(GUID('1cb9ad4c-dbfa-4c32-b178-c2f568a703b2')), 1, None, C.byref(client), types=(P, W.DWORD, P, P))
            call(client, 8, C.byref(fmt), types=(P,))
            head = C.string_at(fmt, 16)
            channels, rate, depth = int.from_bytes(head[2:4], 'little'), int.from_bytes(head[4:8], 'little'), int.from_bytes(head[14:16], 'little')
            if depth != 32:
                raise OSError('unexpected sound format')
            call(client, 3, 0, 0x20000, 2000000, 0, fmt, None, types=(C.c_int, W.DWORD, C.c_longlong, C.c_longlong, P, P))
            ole.CoTaskMemFree(fmt)
            call(client, 14, C.byref(GUID('c8adbd64-e71e-48a0-a4de-185c395cd317')), C.byref(cap), types=(P, P))
            call(client, 10)
            buf, window, level = np.zeros(n, np.float32), np.hanning(n).astype(np.float32), np.zeros(bands)
            edges = np.unique(np.geomspace(2, n * min(14000, rate / 2) / rate, bands + 1).astype(int))
            while len(edges) < bands + 1:                        # low bands share bins, so spread them out
                edges = np.unique(np.append(edges, edges[np.argmax(np.diff(edges))] + 1))
            quiet, began = True, time.time()
            while time.time() - began < 600:                     # reopen now and then, in case the speakers changed
                time.sleep(1 / 24 if not quiet else .15)
                size, heard = C.c_uint32(), False
                call(cap, 5, C.byref(size), types=(P,))
                while size.value:
                    data, frames, flags = P(), C.c_uint32(), W.DWORD()
                    call(cap, 3, C.byref(data), C.byref(frames), C.byref(flags), None, None, types=(P, P, P, P, P))
                    if not flags.value & 2 and frames.value:
                        x = np.ctypeslib.as_array(C.cast(data, C.POINTER(C.c_float)), (frames.value * channels,)).reshape(-1, channels).mean(1)
                        buf = np.concatenate((buf, x))[-n:]
                        heard = heard or float(np.abs(x).max()) > 1e-4
                    call(cap, 4, frames.value, types=(C.c_uint32,))
                    call(cap, 5, C.byref(size), types=(P,))
                if not heard:
                    level *= .6
                else:
                    s = np.abs(np.fft.rfft(buf * window))
                    now = np.array([s[a:max(b, a + 1)].max() for a, b in zip(edges[:-1], edges[1:])])
                    now = np.clip((20 * np.log10(now + 1e-6) + 18 + np.linspace(0, 14, bands)) / 52, 0, 1)
                    level = np.maximum(now, level * .78)
                if level.max() > .02:
                    emit(event='music', v=[int(i * 99) for i in level])
                    quiet = False
                elif not quiet:
                    emit(event='music', v=[0] * bands)
                    quiet = True
        except Exception as e:
            emit(event='note', text=f'music: {e}')
        finally:
            for o in (cap, client, dev, enum):
                try:
                    release(o)
                except Exception:
                    pass
        time.sleep(5)


# ---- PC status ---------------------------------------------------------------

class POWER(C.Structure):
    _fields_ = [('ac', C.c_ubyte), ('flag', C.c_ubyte), ('pct', C.c_ubyte), ('r', C.c_ubyte), ('life', C.c_uint32), ('full', C.c_uint32)]


class MEM(C.Structure):
    _fields_ = [('size', W.DWORD), ('load', W.DWORD)] + [(n, C.c_ulonglong) for n in 'total avail tp ap tv av ae'.split()]


ticks = [0, 0]

def status():
    idle, kern, user = C.c_ulonglong(), C.c_ulonglong(), C.c_ulonglong()
    k.GetSystemTimes(C.byref(idle), C.byref(kern), C.byref(user))
    busy, total = kern.value + user.value - idle.value, kern.value + user.value
    d = total - ticks[1]
    cpu = round(100 * (busy - ticks[0]) / d) if ticks[1] and d else 0
    ticks[:] = [busy, total]
    p, m, net = POWER(), MEM(size=C.sizeof(MEM)), W.DWORD()
    k.GetSystemPowerStatus(C.byref(p))
    k.GlobalMemoryStatusEx(C.byref(m))
    online = C.WinDLL('wininet').InternetGetConnectedState(C.byref(net), 0)
    return {'cpu': cpu, 'ram': m.load, 'ramFree': round(m.avail / 2 ** 30, 1), 'battery': None if p.pct > 100 else p.pct, 'charging': p.ac == 1, 'online': bool(online)}


# ---- Keys --------------------------------------------------------------------

def press(*keys):
    for c in keys:
        u.keybd_event(c, 0, 0, 0)
    for c in reversed(keys):
        u.keybd_event(c, 0, 2, 0)


KEYS = {'start': (0x5B,), 'quick': (0x5B, 0x41), 'alerts': (0x5B, 0x4E), 'play': (0xB3,), 'next': (0xB0,), 'prev': (0xB1,),
        'mute': (0xAD,), 'quieter': (0xAE,), 'louder': (0xAF,),
        'shot': (0x5B, 0x10, 0x53), 'clips': (0x5B, 0x56), 'voice': (0x5B, 0x48), 'tasks': (0x5B, 0x09)}


# ---- Main loop ---------------------------------------------------------------

def open_page(path):
    """serve.mjs opens the page in its own Edge profile, separate from your normal browsing."""
    emit(event='open', path=path)


def worker(jobs):
    """Icons and launches, kept off the main loop because some are slow."""
    ole.CoInitializeEx(None, 2)
    while True:
        m = jobs.get()
        try:
            if m['op'] == 'icon':
                emit(id=m['id'], png=icon(m['target']))
            elif m['op'] == 'launch':
                os.startfile(m['target'])
                emit(id=m['id'], ok=True)
        except Exception as e:
            emit(id=m['id'], error=str(e)[:200])


def main():
    u.SetProcessDpiAwarenessContext(P(-4))
    # Load these before anything waits on stdin: on Windows, loading them at the same time can freeze
    try:
        import numpy, PIL.Image  # noqa: F401
    except ImportError:
        pass
    inbox, jobs = queue.Queue(), queue.Queue()

    def listen():
        for line in sys.stdin:
            try:
                inbox.put(json.loads(line))
            except ValueError:
                pass
        inbox.put({'op': 'quit'})                # serve.mjs is gone, so put Windows back

    for target, args in ((listen, ()), (worker, (jobs,)), (music, ())):
        threading.Thread(target=target, args=args, daemon=True).start()
    ole.CoInitializeEx(None, 2)
    if not FAKE:
        u.RegisterHotKey(None, 1, 0x4003, 0x57)      # Ctrl+Alt+W

    info, scale = screen(), u.GetDpiForSystem() / 96
    full = info.full
    width, height = full.right - full.left, full.bottom - full.top
    if TEST:                                     # everything off screen, Windows untouched
        full.left, full.right = full.left - 9000, full.right - 9000
    areas = {DESK: (full.left, full.top, width, height), BAR: None}                                   # the dock page says how big it is
    ours, shown, last, slow, opened = {}, not FAKE, None, 0, {}
    sent, beat, covered = None, 0, False
    tries, waiting = {}, time.time()
    coming, peeked, again = None, 0, None
    msg = W.MSG()

    # Edge sometimes jumps back to full screen. It does this each time the dock gains or loses the
    # keyboard. Put it straight back and hide it for that blink.
    @WINEVENTPROC
    def moved(_hook, _event, h, obj, _child, _thread, _time):
        if obj == 0 and h:
            o = ours.get(BAR)
            if o and o.h == h and o.seen and o.area:
                r = rect(h)
                if r.right - r.left >= width - 2 and r.bottom - r.top >= height - 2:
                    u.SetLayeredWindowAttributes(h, 0, 0, 2)
                    u.SetWindowPos(h, o.after, *o.area, 0x10 | 0x400 | 0x4000)   # straight back, without waiting for Edge
                    o.seen, o.placed = False, time.time() - .76

    def watch():
        u.SetProcessDpiAwarenessContext(P(-4))
        u.SetWinEventHook(0x800B, 0x800B, None, moved, 0, 0, 2)
        wm = W.MSG()
        while u.GetMessageW(C.byref(wm), None, 0, 0) > 0:
            pass

    if not FAKE:
        threading.Thread(target=watch, daemon=True).start()

    def toggle(on):
        nonlocal shown
        shown = on
        for o in ours.values():
            u.ShowWindow(o.h, 8 if on else 0)
        windows_bar(not on)
        emit(event='shown', on=on)

    try:
        while True:
            while u.PeekMessageW(C.byref(msg), None, 0, 0, 1):
                if msg.message == 0x312:
                    toggle(not shown)
            try:
                m = inbox.get(timeout=.06)
            except queue.Empty:
                m = None
            if m:
                op, h = m.get('op'), m.get('h')
                if op == 'quit':
                    return
                if op in ('launch', 'expect'):
                    skip = {o.h for o in ours.values()}
                    coming = (time.time() + 25, {w['h']: w for w in app_windows(skip)}, u.GetForegroundWindow())
                if op in ('icon', 'launch'):
                    jobs.put(m)
                elif op == 'drag':
                    o = ours.get(BAR)
                    if o and o.area and not o.held:
                        o.held = True
                        threading.Thread(target=o.drag, args=(m['grip'] * scale, full.left, full.right, scale), daemon=True).start()
                elif op == 'size' and not (BAR in ours and ours[BAR].held):
                    x, y, w, h = (round(v * scale) for v in m['area'])
                    areas[BAR] = (full.left + x, full.top + y, w, h)
                    if BAR in ours:
                        ours[BAR].area = areas[BAR]
                        ours[BAR].fit()
                        menu = h > 100 * scale
                        if ours[BAR].quiet(not menu) and menu:
                            bring(ours[BAR].h)
                elif op == 'frame':
                    o = ours.get(BAR if m.get('page') == 'bar' else DESK)
                    if o and m['top'] < 2 and m['side'] < 2:
                        o.bare = True
                elif op == 'key' and m.get('key') in KEYS:
                    press(*KEYS[m['key']])
                elif op == 'lock':
                    u.LockWorkStation()
                elif op == 'toggle':
                    toggle(not shown)
                elif op in ('focus', 'minimize', 'close') and h and u.IsWindow(h) and is_app(h):
                    if op == 'focus':
                        coming, again = None, (h, time.time() + .12, 6)
                        bring(h)
                    elif op == 'minimize':
                        again = None
                        u.ShowWindow(h, 6)
                    else:
                        u.PostMessageW(h, 0x10, 0, 0)
                elif op == 'desktop':
                    for w in app_windows({o.h for o in ours.values()}):
                        if not w['min']:
                            u.ShowWindow(w['h'], 7)

            now = time.time()
            # A slow app can hold on to the front, so check the switch you asked for a few times
            if again and now > again[1]:
                if u.IsWindow(again[0]) and u.GetForegroundWindow() != again[0]:
                    bring(again[0])
                again = (again[0], now + .12, again[2] - 1) if again[2] > 1 else None
            # Something was just opened from the desktop, so bring its window to the front when it shows up
            if coming and now - peeked > .25:
                peeked, skip = now, {o.h for o in ours.values()}
                for w in app_windows(skip):
                    old = coming[1].get(w['h'])
                    if not old or (old['min'] and not w['min']) or (old['title'] != w['title'] and w['exe'] in TALKERS):
                        # Some apps show a splash window first, so keep looking a little longer,
                        # but never pull you away from a window you went to yourself
                        front = u.GetForegroundWindow()
                        if not front or front in skip or front == coming[2] or not u.IsWindowVisible(front):
                            bring(w['h'])
                        coming = (min(coming[0], now + 6), {x['h']: x for x in app_windows(skip)}, w['h'])
                        break
                if now > coming[0]:
                    coming = None
            # Reopen a window of ours if it was closed
            for name in [n for n, o in ours.items() if not u.IsWindow(o.h)]:
                del ours[name]
                emit(event='note', text=f'{name} closed, opening it again')
                opened[name] = now - 43          # in two seconds, not 45
                if name == BAR and shown:
                    windows_bar(True)            # never leave the screen without a taskbar
            if len(ours) < 2 and not FAKE:
                for name, h in find_ours().items():
                    if name not in ours:
                        ours[name] = Ours(h, areas[name], BOTTOM if name == DESK else TOPMOST, PATHS[name])
                for name, path in PATHS.items():
                    if name not in ours and now - opened.get(name, 0) > 45:
                        opened[name], tries[name], waiting = now, tries.get(name, 0) + 1, now
                        if tries[name] > 3:
                            emit(event='note', text=f'{name} keeps closing, so normal Windows stays')
                            return
                        open_page(path)

            if shown:
                ready = [o.fit() for o in ours.values()]
                # Only take the Windows taskbar away once ours is really there
                if len(ready) == 2 and all(ready):
                    if waiting:
                        emit(event='note', text='desktop and bar are in place')
                    waiting = 0
                    windows_bar(False)
                    if now - max(opened.values(), default=now) > 120:
                        tries.clear()
                elif waiting and now - waiting > 60:
                    emit(event='note', text='the windows never got ready, so normal Windows stays')
                    return
                front = u.GetForegroundWindow()
                if DESK in ours and front == ours[DESK].h and last != front:
                    ours[DESK].keep()
                last = front
            if now - slow > .7:
                slow = now
                if shown:
                    for o in ours.values():
                        o.keep()
                now_open = app_windows({o.h for o in ours.values()})
                if now_open != sent:             # only speak up when something changed
                    sent = now_open
                    emit(event='windows', list=now_open)
                if now - beat > 3:
                    beat = now
                    emit(event='status', **status())
                # Step aside for full-screen games and videos
                if shown and BAR in ours:
                    f = next((w['h'] for w in now_open if w['active'] and not w['min']), None)
                    r = rect(f) if f else None
                    over = bool(r) and (r.left, r.top, r.right, r.bottom) == (full.left, full.top, full.right, full.bottom)
                    if over != covered:
                        covered = over
                        u.ShowWindow(ours[BAR].h, 0 if over else 8)
    finally:
        windows_bar(True)
        for o in ours.values():
            if u.IsWindow(o.h):
                u.PostMessageW(o.h, 0x10, 0, 0)


if __name__ == '__main__':
    if '--restore' in sys.argv:
        windows_bar(True)
    else:
        main()
