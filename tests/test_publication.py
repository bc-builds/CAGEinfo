import http.client
import os
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree
from http.server import ThreadingHTTPServer

from server import Database, fighter_ids, make_handler


class PublicationTests(unittest.TestCase):
    def test_public_origin_metadata_sitemap_and_private_file_protection(self):
        with tempfile.TemporaryDirectory() as directory:
            origin = "https://ufcinfo.example"
            server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(Database(Path(directory) / "accounts.sqlite3"), origin, fighter_ids()))
            server.RequestHandlerClass.log_message = lambda *args: None
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            def get(path, host="ufcinfo.example"):
                connection = http.client.HTTPConnection("127.0.0.1", server.server_port)
                connection.request("GET", path, headers={"Host": host})
                response = connection.getresponse()
                status, body = response.status, response.read().decode()
                connection.close()
                return status, body
            try:
                with patch.dict(os.environ, {"GOOGLE_SITE_VERIFICATION": 'token"<test>'}):
                    status, page = get("/")
                    self.assertEqual(status, 200)
                    self.assertIn('rel="canonical" href="https://ufcinfo.example/"', page)
                    self.assertIn('content="token&quot;&lt;test&gt;"', page)
                status, sitemap = get("/sitemap.xml")
                self.assertEqual(status, 200)
                locations = ElementTree.fromstring(sitemap).findall("{*}url/{*}loc")
                urls = [item.text for item in locations]
                self.assertEqual(urls[:2], [origin + "/", origin + "/privacidad"])
                # Every shareable fighter and event address is listed, all on the public origin.
                self.assertIn(origin + "/luchadores/ilia-topuria", urls)
                self.assertTrue(any(url.startswith(origin + "/carteleras/") for url in urls))
                self.assertTrue(all(url.startswith(origin + "/") for url in urls))
                status, robots = get("/robots.txt")
                self.assertEqual(status, 200)
                self.assertIn("Sitemap: https://ufcinfo.example/sitemap.xml", robots)
                for asset in ('/assets/js/app.js', '/assets/css/main.css', '/assets/data/ufc-events.json'):
                    connection = http.client.HTTPConnection('127.0.0.1', server.server_port)
                    connection.request('GET', asset, headers={'Host': 'ufcinfo.example'})
                    response = connection.getresponse()
                    self.assertEqual(response.status, 200)
                    self.assertEqual(response.getheader('Cache-Control'), 'no-cache')
                    modified = response.getheader('Last-Modified')
                    response.read()
                    connection.close()
                    connection = http.client.HTTPConnection('127.0.0.1', server.server_port)
                    connection.request('GET', asset, headers={'Host': 'ufcinfo.example', 'If-Modified-Since': modified})
                    response = connection.getresponse()
                    self.assertEqual(response.status, 304)
                    self.assertEqual(response.getheader('Cache-Control'), 'no-cache')
                    response.read()
                    connection.close()
                self.assertEqual(get("/server.py")[0], 404)
                self.assertEqual(get("/sitemap.xml", "untrusted.example")[0], 403)
            finally:
                server.shutdown()
                server.server_close()
                thread.join()


class LightCatalogueTests(unittest.TestCase):
    """The browser gets the past seasons' fighters in a light form and their full profiles in a file of their own."""
    def test_light_catalogue_and_past_profiles(self):
        import gzip, json
        with tempfile.TemporaryDirectory() as directory:
            server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(Database(Path(directory) / "accounts.sqlite3"), "https://ufcinfo.example", fighter_ids()))
            server.RequestHandlerClass.log_message = lambda *args: None
            threading.Thread(target=server.serve_forever, daemon=True).start()
            def get(path, packed=False):
                connection = http.client.HTTPConnection("127.0.0.1", server.server_port)
                connection.request("GET", path, headers={"Host": "ufcinfo.example", **({"Accept-Encoding": "gzip"} if packed else {})})
                response = connection.getresponse()
                body = response.read()
                connection.close()
                if response.getheader("Content-Encoding") == "gzip":
                    body = gzip.decompress(body)
                return response.status, response.getheader("Content-Type"), body.decode()
            try:
                complete = json.loads(Path("assets/js/fighter-directory-data.js").read_text().split(" = ", 1)[1].strip().removesuffix(";"))
                past_ids = {f["id"] for f in complete if f.get("lastUfcFight")}
                for packed in (False, True):
                    status, kind, body = get("/assets/js/fighter-directory-data.js", packed)
                    self.assertEqual((status, "javascript" in kind), (200, True))
                    light = json.loads(body.split(" = ", 1)[1].strip().removesuffix(";"))
                    self.assertEqual([f["id"] for f in light], [f["id"] for f in complete], "Every fighter, in the same order")
                    for fighter in light:
                        if fighter["id"] in past_ids:
                            self.assertEqual(fighter["details"], "past")
                            self.assertNotIn("birthplace", fighter)
                            if fighter["name"] in ("Tim Sylvia", "Roger Huerta"):   # Debuts in 2002 and 2006.
                                self.assertEqual(fighter.get("earlyDebut", False), fighter["name"] == "Tim Sylvia")
                            self.assertTrue({"first", "last", "image", "record", "division"} <= set(fighter))
                        else:
                            self.assertNotIn("details", fighter)
                status, _, body = get("/assets/js/fighter-directory-past.js", True)
                self.assertEqual(status, 200)
                past = json.loads(body.split(" = ", 1)[1].strip().removesuffix(";"))
                self.assertEqual(set(past), past_ids)
                if past_ids:
                    self.assertIn("info", next(iter(past.values())))
                if past_ids:
                    self.assertLess(len(get("/assets/js/fighter-directory-data.js")[2]), len(Path("assets/js/fighter-directory-data.js").read_text()))
            finally:
                server.shutdown()
