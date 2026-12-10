#!/usr/bin/env python3
"""Exercise the installed Galo APK over ADB on two disposable Android emulators."""

import argparse
from contextlib import contextmanager, ExitStack
import http.cookiejar
import json
import os
from pathlib import Path
import re
import signal
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid
import xml.etree.ElementTree as ET
import zipfile


ROOT = Path(__file__).resolve().parents[1]
PACKAGE = "br.com.andrepaim.galoroutine"
TASK = "Organizar a mochila"
TASK_ID = "organizar-mochila"
HEADLINE = "Demonstração: Galo apresenta a agenda de treinos"
NEWS_ID = "news-demo-1"
OFFLINE = "Sem conexão · mostrando o que está salvo"
PIN = "2468"


class SmokeFailure(Exception):
    pass


def require(condition, message):
    if not condition:
        raise SmokeFailure(message)


def apk_package(apk):
    """Read the package attribute from the APK's compiled Android manifest."""
    with zipfile.ZipFile(apk) as archive:
        manifest = archive.read("AndroidManifest.xml")
    if manifest.lstrip().startswith(b"<"):
        return ET.fromstring(manifest).get("package")

    def number(fmt, offset):
        return struct.unpack_from("<" + fmt, manifest, offset)[0]

    require(number("H", 0) == 3, "The APK has an invalid Android manifest.")
    strings = []

    def length8(offset):
        lead = manifest[offset]
        if lead & 0x80:
            return ((lead & 0x7F) << 8) | manifest[offset + 1], offset + 2
        return lead, offset + 1

    offset = number("H", 2)
    while offset < len(manifest):
        kind, header_size, size = struct.unpack_from("<HHI", manifest, offset)
        require(8 <= header_size <= size <= len(manifest) - offset, "The APK manifest has an invalid chunk.")
        if kind == 1:  # RES_STRING_POOL_TYPE
            utf8 = number("I", offset + 16) & 0x100
            start = offset + number("I", offset + 20)
            for index in range(number("I", offset + 8)):
                entry = start + number("I", offset + header_size + 4 * index)
                if utf8:
                    _, entry = length8(entry)
                    length, entry = length8(entry)
                    strings.append(manifest[entry:entry + length].decode("utf-8"))
                else:
                    length = number("H", entry)
                    entry += 2
                    if length & 0x8000:
                        length = ((length & 0x7FFF) << 16) | number("H", entry)
                        entry += 2
                    strings.append(manifest[entry:entry + 2 * length].decode("utf-16le"))
        elif kind == 0x0102:  # RES_XML_START_ELEMENT_TYPE
            element = offset + header_size
            if strings[number("I", element + 4)] == "manifest":
                start, stride, count = struct.unpack_from("<HHH", manifest, element + 8)
                for index in range(count):
                    attr = element + start + index * stride
                    _, name, raw = struct.unpack_from("<III", manifest, attr)
                    if strings[name] == "package":
                        return strings[raw if raw != 0xFFFFFFFF else number("I", attr + 16)]
        offset += size
    raise SmokeFailure("The APK has no package attribute.")


class KeepRedirect(urllib.request.HTTPRedirectHandler):
    def http_error_302(self, request, response, code, message, headers):
        # The fixture's cookie is set on the redirect. Its HTML build is optional.
        return response


class Fixture:
    def __init__(self, port):
        self.port = port
        self.origin = f"http://127.0.0.1:{port}"
        self.client = urllib.request.build_opener(
            urllib.request.ProxyHandler({}),
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()),
            KeepRedirect(),
        )

    def request(self, path, body=None):
        payload = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(
            self.origin + path, data=payload, headers={"Content-Type": "application/json"},
        )
        with self.client.open(request, timeout=3) as response:
            return json.load(response)

    def sign_in(self):
        with self.client.open(self.origin + "/__fixture/login", timeout=3) as response:
            require(response.code == 302, "The disposable fixture did not issue a web session.")
        self.request("/api/v1/parent/unlock", {"pin": PIN})

    def code(self, role):
        return self.request("/api/v1/devices/pairing", {"role": role})["code"]

    def queue(self):
        return self.request("/api/v1/parent/queue")["completions"]

    def check_credit(self):
        info = self.request("/api/v1/ledger")
        approvals = [entry for entry in info["entries"] if entry["kind"] == "task_approved"]
        require(info["starBalance"] == 15 and [entry["amount"] for entry in approvals] == [3],
                "The disposable ledger did not record a single three-star approval.")
        shown = self.request("/api/v1/galo/news-state")["shownIds"]
        require(NEWS_ID in shown, "The cached headline acknowledgement did not sync.")


@contextmanager
def disposable_fixture(node):
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    with tempfile.TemporaryDirectory(prefix="galo-android-smoke-") as directory:
        output = Path(directory) / "fixture.log"
        env = {**os.environ, "TMPDIR": directory, "ALPHA_FIXTURE_PORT": str(port),
               "NODE_ENV": "test", "GALO_FEED_ENABLED": "false"}
        with output.open("w") as log:
            process = subprocess.Popen(
                [node, "backend/src/alpha-fixture.js"], cwd=ROOT, env=env,
                stdout=log, stderr=subprocess.STDOUT,
            )
        fixture = Fixture(port)
        try:
            deadline = time.monotonic() + 20
            while time.monotonic() < deadline:
                if process.poll() is not None:
                    break
                if f"Disposable fixture {fixture.origin}/__fixture/login" in output.read_text():
                    fixture.sign_in()
                    yield fixture
                    return
                time.sleep(0.15)
            raise SmokeFailure(f"The disposable fixture did not start.\n{output.read_text()}")
        finally:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=5)


def bounds(node):
    box = re.fullmatch(r"\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]", node.get("bounds", ""))
    if box is None:
        return None
    left, top, right, bottom = map(int, box.groups())
    return (left, top, right, bottom) if left < right and top < bottom else None


def view_id(node):
    return node.get("resource-id", "").rsplit("/", 1)[-1]


class Emulator:
    def __init__(self, adb, serial, timeout, keep_installed):
        self.serial = serial
        self.adb_command = [adb, "-s", serial]
        self.timeout = timeout
        self.keep_installed = keep_installed
        self.dump_path = "/data/local/tmp/galo-smoke-" + uuid.uuid4().hex + ".xml"
        self.installed = False
        self.reverse_port = None
        self.last_tree = None

    def adb(self, *arguments, timeout=15, check=True):
        result = subprocess.run(
            [*self.adb_command, *map(str, arguments)],
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout,
        )
        if check and result.returncode:
            # Input arguments can contain a disposable pairing code. Keep them out of errors.
            raise SmokeFailure(f"{self.serial}: {arguments[0]} failed. {(result.stderr or result.stdout).strip()}")
        return result

    def shell(self, *arguments, **kwargs):
        return self.adb("shell", *arguments, **kwargs).stdout

    def preflight(self):
        require(self.adb("get-state").stdout.strip() == "device", f"{self.serial} is not connected.")
        qemu = {self.shell("getprop", name).strip() for name in ("ro.kernel.qemu", "ro.boot.qemu")}
        require("1" in qemu, f"{self.serial} did not identify as an Android emulator.")
        require(self.shell("getprop", "sys.boot_completed").strip() == "1", f"{self.serial} is still booting.")
        users = re.findall(r"UserInfo\{(\d+):", self.shell("pm", "list", "users"))
        require(users == ["0"] and self.shell("am", "get-current-user").strip() == "0",
                f"{self.serial} needs one scratch Android user (user 0).")
        packages = self.shell("pm", "list", "packages", "-u", "--user", "0", PACKAGE).splitlines()
        require(f"package:{PACKAGE}" not in packages,
                f"{self.serial} already has Galo installed or retained. Use a fresh QA emulator.")

    def install(self, apk):
        result = self.adb("install", "--user", "0", str(apk), timeout=120)
        require("Success" in result.stdout.splitlines(), f"{self.serial}: APK installation did not report success.")
        self.installed = True

    def connect(self, port):
        endpoint = f"tcp:{port}"
        self.adb("reverse", "--no-rebind", endpoint, endpoint)
        self.reverse_port = port

    def disconnect(self):
        if self.reverse_port is None:
            return
        endpoint = f"tcp:{self.reverse_port}"
        routes = self.adb("reverse", "--list").stdout.splitlines()
        require(any(line.split()[-2:] == [endpoint, endpoint] for line in routes),
                f"{self.serial}: the test's reverse mapping was changed externally.")
        self.adb("reverse", "--remove", endpoint)
        self.reverse_port = None

    def launch(self, restart=False):
        if restart:
            self.shell("am", "force-stop", "--user", "0", PACKAGE)
        output = self.shell(
            "am", "start", "-W", "--user", "0", "-a", "android.intent.action.MAIN",
            "-c", "android.intent.category.LAUNCHER", "-n", f"{PACKAGE}/.MainActivity",
        )
        require("Status: ok" in output, f"{self.serial}: Android did not launch Galo.\n{output.strip()}")

    def dump(self):
        # An unsuccessful UIAutomator dump can exit successfully. Remove the previous dump first.
        output = self.shell(f"rm -f {self.dump_path} && uiautomator dump {self.dump_path}", timeout=9)
        if "dumped to" not in output:
            return None
        xml = self.adb("exec-out", "cat", self.dump_path, check=False)
        if xml.returncode:
            return None
        try:
            self.last_tree = ET.fromstring(xml.stdout)
        except ET.ParseError:
            return None
        return self.last_tree

    def find(self, *, label=None, description=None, resource=None, contains=None, edit=False,
             exclude=None, scroll=None):
        target = resource or label or description or contains or "server address field"
        deadline = time.monotonic() + self.timeout
        direction = scroll
        previous_scroll = None
        while time.monotonic() < deadline:
            try:
                tree = self.dump()
            except subprocess.TimeoutExpired:
                continue
            if tree is None:
                continue
            nodes = [node for node in tree.iter("node") if node.get("package") == PACKAGE and bounds(node)]
            for node in nodes:
                labels = (node.get("text", ""), node.get("content-desc", ""))
                if (label is not None and label not in labels
                        or resource is not None and view_id(node) != resource
                        or description is not None and node.get("content-desc") != description
                        or contains is not None and not any(contains in value for value in labels)
                        or edit and node.get("class") != "android.widget.EditText"
                        or exclude is not None and view_id(node) == exclude
                        or node.get("enabled") == "false"):
                    continue
                return node
            if direction:
                area = next((bounds(node) for node in nodes if node.get("scrollable") == "true"), None)
                if area:
                    signature = [(view_id(node), node.get("bounds"), node.get("text")) for node in nodes]
                    if signature == previous_scroll:
                        direction = "up" if direction == "down" else "down"
                    previous_scroll = signature
                    left, top, right, bottom = area
                    mid = (left + right) // 2
                    near_top = top + (bottom - top) // 4
                    near_bottom = bottom - (bottom - top) // 4
                    start, stop = (near_bottom, near_top) if direction == "down" else (near_top, near_bottom)
                    self.shell("input", "swipe", mid, start, mid, stop, 360)
                    continue
            time.sleep(0.2)
        raise SmokeFailure(f"{self.serial}: expected {target}. Last visible Galo controls: {self.visible_controls()}")

    def visible_controls(self):
        if self.last_tree is None:
            return "(no Android UI dump)"
        controls = []
        for node in self.last_tree.iter("node"):
            if node.get("package") != PACKAGE or node.get("class") == "android.widget.EditText":
                continue
            hint = node.get("content-desc") or node.get("text") or view_id(node)
            if hint:
                controls.append(hint)
        return ", ".join(controls[-16:]) or "(Galo was not visible)"

    def tap(self, **selector):
        left, top, right, bottom = bounds(self.find(**selector))
        self.shell("input", "tap", (left + right) // 2, (top + bottom) // 2)

    def type_field(self, value, **selector):
        require(re.fullmatch(r"[A-Za-z0-9:/._-]+", value), "Unsafe input for an ADB text field.")
        self.tap(edit=True, **selector)
        self.shell("input", "keycombination", 113, 29)  # Ctrl+A selects any preconfigured origin.
        self.shell("input", "text", value)

    def hide_keyboard(self):
        state = self.shell("dumpsys", "input_method")
        if re.search(r"\b(?:mInputShown|mIsInputViewShown)=true\b", state):
            self.shell("input", "keyevent", "KEYCODE_BACK")

    def balance(self, amount):
        self.find(resource="star_balance", description=f"{amount} estrelas disponíveis", scroll="up")

    def pair(self, fixture, role):
        self.launch()
        self.find(resource="screen_title", label="Conectar à família")
        self.find(resource="pair_device", scroll="down")
        self.type_field(fixture.origin, exclude="pair_code", scroll="up")
        self.type_field(fixture.code(role), resource="pair_code", scroll="down")
        self.hide_keyboard()
        self.tap(resource="pair_device", scroll="down")
        self.balance(12)

    def crash_details(self):
        if not self.installed:
            return
        result = self.adb("logcat", "-d", "-t", "300", "-v", "brief", "AndroidRuntime:E", "*:S", check=False)
        crashes = re.split(r"(?=FATAL EXCEPTION)", result.stdout)
        for crash in crashes:
            if f"Process: {PACKAGE}," in crash:
                print(f"\n{self.serial}: Android runtime crash\n{crash.strip()}", file=sys.stderr)

    def cleanup(self):
        if not self.installed:
            return
        cleanup = [self.disconnect, lambda: self.shell("rm", "-f", self.dump_path)]
        if not self.keep_installed:
            cleanup.append(lambda: self.adb("uninstall", PACKAGE, timeout=30))
        for action in cleanup:
            try:
                action()
            except (SmokeFailure, subprocess.SubprocessError) as error:
                print(f"Cleanup warning: {error}", file=sys.stderr)


def wait_for_review(fixture, timeout):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        queue = fixture.queue()
        if queue:
            require([item["taskId"] for item in queue] == [TASK_ID],
                    "The server queue received an unexpected or duplicate completion.")
            return
        time.sleep(0.4)
    raise SmokeFailure("The queued task did not reach the parent inbox after reconnecting.")


@contextmanager
def crash_on_failure(*emulators):
    try:
        yield
    except Exception:
        for emulator in emulators:
            try:
                emulator.crash_details()
            except (OSError, SmokeFailure, subprocess.SubprocessError):
                pass
        raise


def smoke(child, parent, apk, node):
    # Check both before changing either emulator.
    for emulator in (child, parent):
        emulator.preflight()

    with disposable_fixture(node) as fixture, ExitStack() as cleanup, crash_on_failure(child, parent):
        for emulator, role in ((child, "child"), (parent, "parent")):
            emulator.install(apk)
            cleanup.callback(emulator.cleanup)
            emulator.connect(fixture.port)
            emulator.pair(fixture, role)
            print(f"{role}: launched and paired with 12 stars on {emulator.serial}", flush=True)

        require(not fixture.queue(), "The disposable parent inbox was not empty.")
        child.disconnect()
        # Close the app's existing sockets. No global Wi-Fi or airplane-mode changes are needed.
        child.launch(restart=True)
        child.find(label=OFFLINE)
        child.tap(description=f"Concluir: {TASK}", scroll="down")
        child.find(label=HEADLINE, scroll="down")
        child.find(contains="Salva no aparelho", scroll="down")
        require(not fixture.queue(), "The task reached the server while the child was offline.")
        child.tap(label="Voltar para hoje", scroll="down")
        child.find(label="Aguardando sincronização", scroll="down")
        child.launch(restart=True)
        child.find(label="Aguardando sincronização", scroll="down")
        child.balance(12)
        require(not fixture.queue(), "The child's offline restart sent the pending task early.")
        print("child: cached headline displayed and unsent task persisted through force-stop", flush=True)

        child.connect(fixture.port)
        child.tap(resource="screen_options")
        child.tap(label="Atualizar")
        wait_for_review(fixture, child.timeout)
        child.find(label="Aguardando revisão", scroll="up")

        parent.tap(resource="open_parent", scroll="down")
        parent.type_field(PIN, resource="parent_pin")
        parent.hide_keyboard()
        parent.tap(resource="unlock_parent", scroll="down")
        parent.tap(description=f"Aprovar: {TASK}", scroll="down")
        parent.find(label="Tudo em dia por aqui.")
        parent.tap(description="Voltar para hoje")
        parent.balance(15)
        child.balance(15)
        child.find(label="Aprovada", scroll="down")
        fixture.check_credit()
        print("PASS: one approval credited 12 → 15 stars on both emulators", flush=True)


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--child", required=True, metavar="emulator-N", help="Explicit serial of a clean child emulator")
    parser.add_argument("--parent", required=True, metavar="emulator-N", help="Explicit serial of a different clean parent emulator")
    parser.add_argument("--apk", required=True, type=Path, help="Path to the Galo debug or signed APK")
    parser.add_argument("--adb", default="adb", help="Path to Android Platform Tools adb")
    parser.add_argument("--node", default="node", help="Path to Node.js 22 or later")
    parser.add_argument("--timeout", type=float, default=45, help="Maximum wait per UI assertion in seconds (default: 45)")
    parser.add_argument("--keep-installed", action="store_true", help="Keep the two freshly installed scratch APKs for inspection")
    args = parser.parse_args()
    if not all(re.fullmatch(r"emulator-[0-9]+", serial) for serial in (args.child, args.parent)):
        parser.error("Both serials must explicitly identify local Android emulators.")
    if args.child == args.parent:
        parser.error("Choose two different emulators.")
    if not 5 <= args.timeout <= 180:
        parser.error("--timeout must be between 5 and 180 seconds.")
    return args


def main():
    args = arguments()
    devices = [Emulator(args.adb, serial, args.timeout, args.keep_installed) for serial in (args.child, args.parent)]
    try:
        apk = args.apk.resolve(strict=True)
        require(apk_package(apk) == PACKAGE, f"The APK must contain package {PACKAGE}.")
        smoke(*devices, apk, args.node)
        return 0
    except (SmokeFailure, OSError, ValueError, zipfile.BadZipFile, struct.error, KeyError, ET.ParseError,
            IndexError, subprocess.SubprocessError) as error:
        print(f"Android smoke failed: {error}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("Android smoke interrupted.", file=sys.stderr)
        return 130


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    sys.exit(main())
