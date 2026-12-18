import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  normalizeOwnerPlaylistLink,
  parseOwnerPlaylistUrl,
} from "./owner-playlist.ts";

describe("owner-playlist parse", () => {
  it("accepts YouTube and YouTube Music playlist links", () => {
    const yt = parseOwnerPlaylistUrl(
      "https://www.youtube.com/playlist?list=PLrAXtmRdnEQy6nuLMOVuFqvBuixv9nLd6",
    );
    assert.equal(yt?.provider, "youtube");
    assert.match(yt?.url ?? "", /list=PLrAXtmRdnEQy6nuLMOVuFqvBuixv9nLd6/);

    const music = parseOwnerPlaylistUrl(
      "https://music.youtube.com/playlist?list=OLAK5uy_testplaylistid0123456789",
    );
    assert.equal(music?.provider, "youtube");

    const watch = parseOwnerPlaylistUrl(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLrAXtmRdnEQy6nuLMOVuFqvBuixv9nLd6",
    );
    assert.equal(watch?.provider, "youtube");
  });

  it("rejects bare YouTube videos without list=", () => {
    assert.equal(
      parseOwnerPlaylistUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
      null,
    );
    assert.equal(parseOwnerPlaylistUrl("https://youtu.be/dQw4w9WgXcQ"), null);
  });

  it("accepts Spotify playlist open URLs and URIs", () => {
    const open = parseOwnerPlaylistUrl(
      "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc",
    );
    assert.equal(open?.provider, "spotify");
    assert.equal(
      open?.url,
      "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M",
    );

    const uri = parseOwnerPlaylistUrl("spotify:playlist:37i9dQZF1DXcBWIGoYBM5M");
    assert.equal(uri?.provider, "spotify");
  });

  it("accepts Melon playlist links with plylstSeq", () => {
    const melon = parseOwnerPlaylistUrl(
      "https://www.melon.com/mymusic/playlist/mymusicplaylistview_list.htm?plylstSeq=501234567",
    );
    assert.equal(melon?.provider, "melon");
    assert.match(melon?.url ?? "", /plylstSeq=501234567/);
  });

  it("rejects unrelated and empty URLs", () => {
    assert.equal(parseOwnerPlaylistUrl(""), null);
    assert.equal(parseOwnerPlaylistUrl("https://example.com/playlist/1"), null);
    assert.equal(parseOwnerPlaylistUrl("not a url"), null);
  });

  it("normalizes stored playlist rows", () => {
    assert.equal(normalizeOwnerPlaylistLink(null), null);
    assert.deepEqual(
      normalizeOwnerPlaylistLink({
        provider: "youtube",
        url: " https://www.youtube.com/playlist?list=PLabc ",
      }),
      {
        provider: "youtube",
        url: "https://www.youtube.com/playlist?list=PLabc",
      },
    );
  });
});
