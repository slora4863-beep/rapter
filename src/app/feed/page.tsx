"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";


type Profile = {
  id: string;
  display_name: string | null;
  username: string | null;
  bio: string | null;
  avatar_path: string | null;
  avatar_url?: string;
};

type Comment = {
  id: string;
  post_id: string;
  user_id: string;
  content: string;
  created_at: string;
  author?: Profile;
};

type MusicTrack = {
  id: string;
  title: string;
  artist: string | null;
  genre: string | null;
  storage_path: string;
  duration_seconds: number | null;
  license_name: string;
  license_url: string | null;
  audio_url?: string;
};

type Post = {
  id: string;
  user_id: string;
  content: string | null;
  image_path: string | null;
  created_at: string;
  music_source: "upload" | "library" | null;
  music_title: string | null;
  music_artist: string | null;
  music_storage_path: string | null;
  music_provider: string | null;
  music_track_id: string | null;
  music_duration_seconds: number | null;
  community_id?: string | null;
  author?: Profile;
  image_url?: string;
  audio_url?: string;
  like_count?: number;
  comments?: Comment[];
};

type FanRow = {
  fan_id: string;
  creator_id: string;
};

type Community = {
  id: string;
  name: string;
  slug: string;
  description: string;
  created_by: string;
  created_at: string;
  member_count: number;
  is_member: boolean;
  role: "owner" | "member" | null;
};

const BUCKET = "rapter-media";
const AUDIO_BUCKET = "rapter-audio";
const MAX_AUDIO_SIZE = 15 * 1024 * 1024;
const ALLOWED_AUDIO_TYPES = new Set(["audio/mpeg", "audio/mp4", "audio/aac", "audio/ogg", "audio/wav", "audio/webm", "audio/flac"]);

// Generate temporary URLs for profile pictures stored in the private bucket.
async function addAvatarUrls(items: Profile[]): Promise<Profile[]> {
  return Promise.all(
    items.map(async (person) => {
      if (!person.avatar_path) return { ...person, avatar_url: "" };

      const { data, error } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(person.avatar_path, 3600);

      if (error) {
        console.error("Could not load profile picture:", error.message);
        return { ...person, avatar_url: "" };
      }

      return { ...person, avatar_url: data?.signedUrl ?? "" };
    })
  );
}

export default function HomePage() {
  const router = useRouter();

  const [userId, setUserId] = useState("");
  const [email, setEmail] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [fanList, setFanList] = useState<Profile[]>([]);
  const [fanListTitle, setFanListTitle] = useState("");
  const [fanListLoading, setFanListLoading] = useState(false);
  const [section, setSection] = useState("Home");
  const [postText, setPostText] = useState("");
  const [postFile, setPostFile] = useState<File | null>(null);
  const [musicFile, setMusicFile] = useState<File | null>(null);
  const [musicTitle, setMusicTitle] = useState("");
  const [musicArtist, setMusicArtist] = useState("");
  const [musicTracks, setMusicTracks] = useState<MusicTrack[]>([]);
  const [musicSearch, setMusicSearch] = useState("");
  const [selectedMusicTrack, setSelectedMusicTrack] = useState<MusicTrack | null>(null);
  const [activeAudioPostId, setActiveAudioPostId] = useState<string | null>(null);
  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({});
  const [profileFile, setProfileFile] = useState<File | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");

  const [searchText, setSearchText] = useState("");
  const [searchResults, setSearchResults] = useState<Profile[]>([]);
  const [recentSearches, setRecentSearches] = useState<Profile[]>([]);
  const [searching, setSearching] = useState(false);

  const [liked, setLiked] = useState<string[]>([]);
  const [liking, setLiking] = useState<string[]>([]);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commenting, setCommenting] = useState<string[]>([]);
  const [deletingComment, setDeletingComment] = useState<string[]>([]);
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(null);
  const [publicProfile, setPublicProfile] = useState<Profile | null>(null);

  const [communities, setCommunities] = useState<Community[]>([]);
  const [communityName, setCommunityName] = useState("");
  const [communityDescription, setCommunityDescription] = useState("");
  const [creatingCommunity, setCreatingCommunity] = useState(false);
  const [selectedCommunityId, setSelectedCommunityId] = useState<string | null>(null);
  const [communityPostText, setCommunityPostText] = useState("");
  const [communityPostFile, setCommunityPostFile] = useState<File | null>(null);
  const [communityPostSaving, setCommunityPostSaving] = useState(false);
  const [communityActionId, setCommunityActionId] = useState<string | null>(null);

  // Fan system state:
  // fanOfIds contains the creators that the current user is a fan of.
  const [fanStats, setFanStats] = useState<
    Record<string, { fans: number; fanOf: number }>
  >({});
  const [fanOfIds, setFanOfIds] = useState<string[]>([]);
  const [fanLoading, setFanLoading] = useState<string[]>([]);

  async function loadCommunities(uid: string) {
    const [{ data: communityRows, error: communityError }, { data: membershipRows, error: membershipError }] = await Promise.all([
      supabase.from("communities").select("id, name, slug, description, created_by, created_at").order("created_at", { ascending: false }),
      supabase.from("community_members").select("community_id, user_id, role"),
    ]);

    if (communityError || membershipError) {
      setMessage("Could not load communities: " + (communityError?.message || membershipError?.message));
      return;
    }

    const memberships = membershipRows ?? [];
    setCommunities((communityRows ?? []).map((community) => {
      const members = memberships.filter((item) => item.community_id === community.id);
      const mine = members.find((item) => item.user_id === uid);
      return {
        ...community,
        member_count: members.length,
        is_member: Boolean(mine),
        role: (mine?.role as "owner" | "member" | undefined) ?? null,
      };
    }));
  }

  async function createCommunity() {
    const name = communityName.trim();
    const description = communityDescription.trim();
    if (name.length < 3 || name.length > 60) {
      setMessage("Community name must be between 3 and 60 characters.");
      return;
    }
    if (description.length > 500) {
      setMessage("Description must be 500 characters or fewer.");
      return;
    }

    setCreatingCommunity(true);
    setMessage("");
    try {
      const baseSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 45) || "community";
      const slug = baseSlug + "-" + crypto.randomUUID().slice(0, 8);
      const { data: created, error: createError } = await supabase
        .from("communities")
        .insert({ name, slug, description, created_by: userId })
        .select("id")
        .single();
      if (createError) throw createError;

      const { error: memberError } = await supabase.from("community_members").insert({
        community_id: created.id,
        user_id: userId,
        role: "owner",
      });
      if (memberError) throw memberError;

      setCommunityName("");
      setCommunityDescription("");
      setSelectedCommunityId(created.id);
      await loadCommunities(userId);
      setMessage("Your community has been created!");
    } catch (error) {
      setMessage("Could not create community: " + (error instanceof Error ? error.message : "Please try again."));
    } finally {
      setCreatingCommunity(false);
    }
  }

  async function joinCommunity(communityId: string) {
    setCommunityActionId(communityId);
    setMessage("");
    const { error } = await supabase.from("community_members").insert({
      community_id: communityId,
      user_id: userId,
      role: "member",
    });
    if (error && error.code !== "23505") {
      setMessage("Could not join community: " + error.message);
    } else {
      await loadCommunities(userId);
      setMessage("You joined the community!");
    }
    setCommunityActionId(null);
  }

  async function leaveCommunity(communityId: string) {
    const community = communities.find((item) => item.id === communityId);
    if (!community || community.role === "owner") return;
    setCommunityActionId(communityId);
    const { error } = await supabase.from("community_members")
      .delete()
      .eq("community_id", communityId)
      .eq("user_id", userId);
    if (error) setMessage("Could not leave community: " + error.message);
    else {
      setSelectedCommunityId(null);
      await loadCommunities(userId);
      setMessage("You left the community.");
    }
    setCommunityActionId(null);
  }

  async function createCommunityPost() {
    const content = communityPostText.trim();
    if (!selectedCommunityId || (!content && !communityPostFile)) return;
    setCommunityPostSaving(true);
    setMessage("");
    try {
      const imagePath = communityPostFile ? await uploadImage(communityPostFile, "community-posts") : null;
      const { error } = await supabase.from("posts").insert({
      user_id: userId,
      content: content || null,
      image_path: imagePath,
      community_id: selectedCommunityId,
      music_source: null,
      music_title: null,
      music_artist: null,
      music_storage_path: null,
      music_provider: null,
      music_track_id: null,
      music_duration_seconds: null,
      });
      if (error) throw error;
      setCommunityPostText("");
      setCommunityPostFile(null);
      await loadData(userId);
      setMessage("Your community post has been published!");
    } catch (error) {
      setMessage("Could not publish to community: " + (error instanceof Error ? error.message : "Please try again."));
    } finally {
      setCommunityPostSaving(false);
    }
  }

  async function loadSearchHistory(uid: string) {
    const { data, error } = await supabase
      .from("profile_search_history")
      .select("searched_profile_id, searched_at")
      .eq("user_id", uid)
      .order("searched_at", { ascending: false })
      .limit(12);

    if (error) {
      console.error("Could not load profile search history:", error.message);
      return;
    }

    const ids = [...new Set((data ?? []).map((item) => item.searched_profile_id))];
    if (ids.length === 0) {
      setRecentSearches([]);
      return;
    }

    const { data: people, error: peopleError } = await supabase
      .from("profiles")
      .select("id, display_name, username, bio, avatar_path")
      .in("id", ids);

    if (peopleError) {
      console.error("Could not load searched profiles:", peopleError.message);
      return;
    }

    const withAvatars = await addAvatarUrls((people ?? []) as Profile[]);
    setRecentSearches(ids.map((id) => withAvatars.find((person) => person.id === id)).filter((person): person is Profile => Boolean(person)));
  }

  async function clearSearchHistory() {
    const { error } = await supabase
      .from("profile_search_history")
      .delete()
      .eq("user_id", userId);

    if (error) {
      setMessage("Could not clear search history: " + error.message);
      return;
    }
    setRecentSearches([]);
  }

  function openPublicProfile(person: Profile) {
    setPublicProfile(person);
    setOpenCommentsPostId(null);
    setSection("Public Profile");
    setMessage("");
  }

  const loadData = useCallback(async (uid: string) => {
    const { data: profileData, error: profileError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", uid)
      .single();

    if (profileError) {
      setMessage("Could not load your profile: " + profileError.message);
    } else if (profileData) {
      const [currentProfile] = await addAvatarUrls([profileData as Profile]);

      setProfile(currentProfile);
      setDisplayName(currentProfile.display_name ?? "");
      setUsername(currentProfile.username ?? "");
      setBio(currentProfile.bio ?? "");
    }

    const { data: postData, error: postError } = await supabase
      .from("posts")
      .select("*")
      .order("created_at", { ascending: false });

    if (postError) {
      setMessage("Could not load posts: " + postError.message);
      return;
    }

    // Load fan relationships and calculate each user's counts.
    const { data: fanData, error: fanError } = await supabase
      .from("fans")
      .select("fan_id, creator_id");

    if (fanError) {
      setMessage("Could not load fans: " + fanError.message);
      setFanStats({});
      setFanOfIds([]);
    } else {
      const rows = (fanData ?? []) as FanRow[];
      const stats: Record<string, { fans: number; fanOf: number }> = {};

      for (const row of rows) {
        if (!stats[row.creator_id]) {
          stats[row.creator_id] = { fans: 0, fanOf: 0 };
        }

        if (!stats[row.fan_id]) {
          stats[row.fan_id] = { fans: 0, fanOf: 0 };
        }

        stats[row.creator_id].fans += 1;
        stats[row.fan_id].fanOf += 1;
      }

      setFanStats(stats);
      setFanOfIds(
        rows
          .filter((row) => row.fan_id === uid)
          .map((row) => row.creator_id)
      );
    }

    const { data: trackData, error: trackError } = await supabase
      .from("music_tracks")
      .select("id, title, artist, genre, storage_path, duration_seconds, license_name, license_url")
      .eq("is_published", true)
      .eq("rights_confirmed", true)
      .order("title", { ascending: true });

    if (trackError) {
      console.error("Could not load RAPTER Music Library:", trackError.message);
      setMusicTracks([]);
    } else {
      const tracksWithUrls = await Promise.all(
        ((trackData ?? []) as MusicTrack[]).map(async (track) => {
          const { data, error } = await supabase.storage
            .from(AUDIO_BUCKET)
            .createSignedUrl(track.storage_path, 3600);
          if (error) {
            console.error("Could not create music preview URL:", error.message);
            return { ...track, audio_url: "" };
          }
          return { ...track, audio_url: data?.signedUrl ?? "" };
        })
      );
      setMusicTracks(tracksWithUrls);
    }

    const availableTracks = (trackData ?? []) as MusicTrack[];
    const rawPosts = (postData ?? []) as Post[];
    const authorIds = [...new Set(rawPosts.map((post) => post.user_id))];

    let profiles: Profile[] = [];

    if (authorIds.length > 0) {
      const { data: authorData } = await supabase
        .from("profiles")
        .select("id, display_name, username, bio, avatar_path")
        .in("id", authorIds);

      profiles = await addAvatarUrls((authorData ?? []) as Profile[]);
    }

    const enrichedPosts = await Promise.all(
      rawPosts.map(async (post) => {
        const author = profiles.find((item) => item.id === post.user_id);
        let imageUrl = "";

        if (post.image_path) {
          const { data } = await supabase.storage
            .from(BUCKET)
            .createSignedUrl(post.image_path, 3600);

          imageUrl = data?.signedUrl ?? "";
        }

        let audioUrl = "";
        if (post.music_source === "upload" && post.music_storage_path) {
          const { data: audioData, error: audioError } = await supabase.storage
            .from(AUDIO_BUCKET)
            .createSignedUrl(post.music_storage_path, 3600);
          if (audioError) {
            console.error("Could not load post music:", audioError.message);
          } else {
            audioUrl = audioData?.signedUrl ?? "";
          }
        } else if (post.music_source === "library" && post.music_track_id) {
          const track = availableTracks.find((item) => item.id === post.music_track_id);
          if (track) {
            const { data: audioData, error: audioError } = await supabase.storage
              .from(AUDIO_BUCKET)
              .createSignedUrl(track.storage_path, 3600);
            if (audioError) {
              console.error("Could not load library track:", audioError.message);
            } else {
              audioUrl = audioData?.signedUrl ?? "";
            }
          }
        }

        return {
          ...post,
          author,
          image_url: imageUrl,
          audio_url: audioUrl,
        };
      })
    );

    // Load saved likes so the feed reflects database state after every refresh.
    const postIds = enrichedPosts.map((post) => post.id);

    if (postIds.length === 0) {
      setLiked([]);
      setPosts([]);
      return;
    }

    const { data: likeData, error: likeError } = await supabase
      .from("post_likes")
      .select("post_id, user_id")
      .in("post_id", postIds);

    if (likeError) {
      setMessage("Could not load likes: " + likeError.message);
      setPosts(enrichedPosts.map((post) => ({ ...post, like_count: 0 })));
      setLiked([]);
      return;
    }

    const likeRows = likeData ?? [];
    const counts = new Map<string, number>();

    for (const like of likeRows) {
      counts.set(like.post_id, (counts.get(like.post_id) ?? 0) + 1);
    }

    setLiked(
      likeRows
        .filter((like) => like.user_id === uid)
        .map((like) => like.post_id)
    );

    // Load comments and their authors for every post in the feed.
    const { data: commentData, error: commentError } = await supabase
      .from("comments")
      .select("id, post_id, user_id, content, created_at")
      .in("post_id", postIds)
      .order("created_at", { ascending: true });

    let enrichedComments: Comment[] = [];

    if (commentError) {
      setMessage("Could not load comments: " + commentError.message);
    } else {
      const rawComments = (commentData ?? []) as Comment[];
      const commentAuthorIds = [
        ...new Set(rawComments.map((comment) => comment.user_id)),
      ];

      let commentProfiles: Profile[] = [];

      if (commentAuthorIds.length > 0) {
        const { data: commentAuthorData } = await supabase
          .from("profiles")
          .select("id, display_name, username, bio, avatar_path")
          .in("id", commentAuthorIds);

        commentProfiles = await addAvatarUrls(
          (commentAuthorData ?? []) as Profile[]
        );
      }

      enrichedComments = rawComments.map((comment) => ({
        ...comment,
        author: commentProfiles.find((person) => person.id === comment.user_id),
      }));
    }

    setPosts(
      enrichedPosts.map((post) => ({
        ...post,
        like_count: counts.get(post.id) ?? 0,
        comments: enrichedComments.filter(
          (comment) => comment.post_id === post.id
        ),
      }))
    );
  }, []);

  useEffect(() => {
    async function initialize() {
      const { data, error } = await supabase.auth.getUser();

      if (error || !data.user) {
        router.replace("/login");
        return;
      }

      setUserId(data.user.id);
      setEmail(data.user.email ?? "");
      await loadData(data.user.id);
      await loadSearchHistory(data.user.id);
      await loadCommunities(data.user.id);
      setLoading(false);
    }

    initialize();
  }, [router, loadData]);

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  async function uploadImage(file: File, folder: string) {
    if (!file.type.startsWith("image/")) {
      throw new Error("Please select an image file.");
    }

    if (file.size > 5 * 1024 * 1024) {
      throw new Error("Images must be smaller than 5 MB.");
    }

    const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${userId}/${folder}/${crypto.randomUUID()}.${extension}`;

    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(path, file, { contentType: file.type });

    if (error) throw error;
    return path;
  }

  async function uploadAudio(file: File) {
    if (!ALLOWED_AUDIO_TYPES.has(file.type)) {
      throw new Error("Choose an MP3, MP4, AAC, OGG, WAV, WEBM, or FLAC audio file.");
    }
    if (file.size > MAX_AUDIO_SIZE) {
      throw new Error("Audio files must be 15 MB or smaller.");
    }
    const extension = file.name.split(".").pop()?.toLowerCase() || "mp3";
    const path = `${userId}/posts/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage
      .from(AUDIO_BUCKET)
      .upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw error;
    return path;
  }

  async function createPost() {
    if (!postText.trim() && !postFile && !musicFile && !selectedMusicTrack) {
      setMessage("Write something, choose an image, or add music first.");
      return;
    }
    if (musicFile && !musicTitle.trim()) {
      setMessage("Add a title for your uploaded audio.");
      return;
    }
    if (musicFile && selectedMusicTrack) {
      setMessage("Choose either an uploaded audio file or a library track, not both.");
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      let imagePath: string | null = null;
      let audioPath: string | null = null;

      if (postFile) imagePath = await uploadImage(postFile, "posts");
      if (musicFile) audioPath = await uploadAudio(musicFile);

      const musicFields = selectedMusicTrack
        ? {
            music_source: "library",
            music_title: selectedMusicTrack.title,
            music_artist: selectedMusicTrack.artist,
            music_storage_path: null,
            music_provider: "rapter",
            music_track_id: selectedMusicTrack.id,
            music_duration_seconds: selectedMusicTrack.duration_seconds,
          }
        : musicFile
          ? {
              music_source: "upload",
              music_title: musicTitle.trim(),
              music_artist: musicArtist.trim() || null,
              music_storage_path: audioPath,
              music_provider: null,
              music_track_id: null,
              music_duration_seconds: null,
            }
          : {
              music_source: null,
              music_title: null,
              music_artist: null,
              music_storage_path: null,
              music_provider: null,
              music_track_id: null,
              music_duration_seconds: null,
            };

      const { error } = await supabase.from("posts").insert({
        user_id: userId,
        content: postText.trim(),
        image_path: imagePath,
        ...musicFields,
      });

      if (error) {
        if (audioPath) await supabase.storage.from(AUDIO_BUCKET).remove([audioPath]);
        throw error;
      }

      setPostText("");
      setPostFile(null);
      setMusicFile(null);
      setMusicTitle("");
      setMusicArtist("");
      setSelectedMusicTrack(null);
      await loadData(userId);
      setMessage("Your post has been published!");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not publish post."
      );
    } finally {
      setSaving(false);
    }
  }

  async function saveProfile() {
    setSaving(true);
    setMessage("");

    try {
      let avatarPath = profile?.avatar_path ?? null;

      if (profileFile) {
        avatarPath = await uploadImage(profileFile, "profile");
      }

      const cleanUsername = username.trim().replace(/^@/, "").toLowerCase();

      const { error } = await supabase
        .from("profiles")
        .update({
          display_name: displayName.trim(),
          username: cleanUsername || null,
          bio: bio.trim(),
          avatar_path: avatarPath,
        })
        .eq("id", userId);

      if (error) throw error;

      setProfileFile(null);
      await loadData(userId);
      setMessage("Profile updated successfully!");
    } catch (error: unknown) {
      const details =
        error && typeof error === "object" && "message" in error
          ? String(error.message)
          : String(error);

      setMessage("Could not update profile: " + details);
    } finally {
      setSaving(false);
    }
  }

  async function searchUsers() {
    const term = searchText.trim();

    if (!term) {
      setSearchResults([]);
      return;
    }

    setSearching(true);
    setMessage("");

    const safeTerm = term.replace(/[,%()]/g, " ").trim();

    const { data, error } = await supabase
      .from("profiles")
      .select("id, display_name, username, bio, avatar_path")
      .or(
        `display_name.ilike.%${safeTerm}%,username.ilike.%${safeTerm}%`
      )
      .limit(20);

    if (error) {
      setMessage("Search failed: " + error.message);
      setSearchResults([]);
    } else {
      const peopleWithAvatars = await addAvatarUrls((data ?? []) as Profile[]);
      setSearchResults(peopleWithAvatars);

      const searchedPeople = peopleWithAvatars.filter((person) => person.id !== userId);
      if (searchedPeople.length > 0) {
        const historyRows = searchedPeople.map((person) => ({
          user_id: userId,
          searched_profile_id: person.id,
          searched_at: new Date().toISOString(),
        }));
        const { error: historyError } = await supabase
          .from("profile_search_history")
          .upsert(historyRows, { onConflict: "user_id,searched_profile_id" });

        if (historyError) {
          console.error("Could not save profile search history:", historyError.message);
        } else {
          await loadSearchHistory(userId);
        }
      }
    }

    setSearching(false);
  }

  async function deletePost(postId: string) {
    if (!window.confirm("Delete this post permanently?")) return;
    const postToDelete = posts.find((post) => post.id === postId);

    const { error } = await supabase
      .from("posts")
      .delete()
      .eq("id", postId)
      .eq("user_id", userId);

    if (error) {
      setMessage("Could not delete post: " + error.message);
    } else {
      if (postToDelete?.music_source === "upload" && postToDelete.music_storage_path) {
        const { error: storageError } = await supabase.storage
          .from(AUDIO_BUCKET)
          .remove([postToDelete.music_storage_path]);
        if (storageError) console.error("Could not remove post audio:", storageError.message);
      }
      setPosts((current) => current.filter((post) => post.id !== postId));
      if (activeAudioPostId === postId) setActiveAudioPostId(null);
      setMessage("Post deleted.");
    }
  }

  async function togglePostMusic(post: Post) {
    const audio = audioRefs.current[post.id];
    if (!audio || !post.audio_url) {
      setMessage("This track is not available right now.");
      return;
    }

    if (activeAudioPostId === post.id && !audio.paused) {
      audio.pause();
      setActiveAudioPostId(null);
      return;
    }

    Object.entries(audioRefs.current).forEach(([id, player]) => {
      if (id !== post.id && player) {
        player.pause();
        player.currentTime = 0;
      }
    });

    try {
      await audio.play();
      setActiveAudioPostId(post.id);
      setMessage("");
    } catch {
      setMessage("Your browser blocked playback. Press Play again to start the music.");
    }
  }

  async function toggleLike(postId: string) {
    if (liking.includes(postId)) return;

    const alreadyLiked = liked.includes(postId);
    setLiking((current) => [...current, postId]);
    setMessage("");

    try {
      if (alreadyLiked) {
        const { error } = await supabase
          .from("post_likes")
          .delete()
          .eq("post_id", postId)
          .eq("user_id", userId);

        if (error) throw error;

        setLiked((current) => current.filter((id) => id !== postId));
        setPosts((current) =>
          current.map((post) =>
            post.id === postId
              ? { ...post, like_count: Math.max(0, (post.like_count ?? 0) - 1) }
              : post
          )
        );
      } else {
        const { error } = await supabase.from("post_likes").insert({
          post_id: postId,
          user_id: userId,
        });

        if (error) throw error;

        setLiked((current) => [...current, postId]);
        setPosts((current) =>
          current.map((post) =>
            post.id === postId
              ? { ...post, like_count: (post.like_count ?? 0) + 1 }
              : post
          )
        );
      }
    } catch (error) {
      const details =
        error instanceof Error ? error.message : "Please try again.";
      setMessage("Could not update like: " + details);
    } finally {
      setLiking((current) => current.filter((id) => id !== postId));
    }
  }

  async function toggleFan(creatorId: string) {
    if (creatorId === userId || fanLoading.includes(creatorId)) return;

    const alreadyFan = fanOfIds.includes(creatorId);

    setFanLoading((current) => [...current, creatorId]);
    setMessage("");

    try {
      if (alreadyFan) {
        const { error } = await supabase
          .from("fans")
          .delete()
          .eq("fan_id", userId)
          .eq("creator_id", creatorId);

        if (error) throw error;
      } else {
        const { error } = await supabase.from("fans").insert({
          fan_id: userId,
          creator_id: creatorId,
        });

        if (error) throw error;
      }

      await loadData(userId);
      setMessage(
        alreadyFan ? "You are no longer a fan." : "You are now a fan!"
      );
    } catch (error) {
      setMessage(
        "Could not update fan status: " +
          (error instanceof Error ? error.message : "Please try again.")
      );
    } finally {
      setFanLoading((current) =>
        current.filter((id) => id !== creatorId)
      );
    }
  }

  async function submitComment(postId: string) {
    const content = (commentDrafts[postId] ?? "").trim();

    if (!content) {
      setMessage("Write a comment before submitting.");
      return;
    }

    if (content.length > 1000) {
      setMessage("Comments must be 1000 characters or fewer.");
      return;
    }

    if (commenting.includes(postId)) return;

    setCommenting((current) => [...current, postId]);
    setMessage("");

    try {
      const { error } = await supabase.from("comments").insert({
        post_id: postId,
        user_id: userId,
        content,
      });

      if (error) throw error;

      setCommentDrafts((current) => ({ ...current, [postId]: "" }));
      await loadData(userId);
    } catch (error) {
      const details =
        error instanceof Error ? error.message : "Please try again.";
      setMessage("Could not add comment: " + details);
    } finally {
      setCommenting((current) => current.filter((id) => id !== postId));
    }
  }

  async function removeComment(commentId: string, postId: string) {
    if (deletingComment.includes(commentId)) return;

    setDeletingComment((current) => [...current, commentId]);
    setMessage("");

    try {
      const { error } = await supabase
        .from("comments")
        .delete()
        .eq("id", commentId)
        .eq("user_id", userId);

      if (error) throw error;

      setPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? {
                ...post,
                comments: (post.comments ?? []).filter(
                  (comment) => comment.id !== commentId
                ),
              }
            : post
        )
      );
    } catch (error) {
      const details =
        error instanceof Error ? error.message : "Please try again.";
      setMessage("Could not delete comment: " + details);
    } finally {
      setDeletingComment((current) =>
        current.filter((id) => id !== commentId)
      );
    }
  }

  function formatDate(date: string) {
    return new Date(date).toLocaleString();
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#080d19] text-white">
        Loading RAPTER...
      </main>
    );
  }

  if (!userId) return null;

  const visiblePosts =
    section === "History"
      ? posts.filter((post) => post.user_id === userId && !post.community_id)
      : posts.filter((post) => !post.community_id);

  return (
    <main className="min-h-screen bg-[#080d19] text-white">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#080d19]/95 px-4 py-4 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <button
            onClick={() => setSection("Home")}
            className="text-2xl font-black tracking-[0.2em] text-blue-400"
          >
            RAPTER
          </button>

          <div className="flex items-center gap-3">
            <span className="hidden max-w-48 truncate text-sm text-gray-400 sm:block">
              {email}
            </span>
            <button
              onClick={() => setSection("Profile")}
              className="flex items-center gap-2 rounded-full bg-blue-600/20 px-3 py-2 text-sm text-blue-300 hover:bg-blue-600/30"
            >
              {profile?.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt="My profile"
                  className="h-8 w-8 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 font-bold text-white">
                  {(displayName || email).charAt(0).toUpperCase()}
                </span>
              )}
              <span>My Profile</span>
            </button>
            <button
              onClick={handleLogout}
              className="rounded-lg border border-white/10 px-3 py-2 text-sm hover:bg-white/10"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 lg:grid-cols-[210px_minmax(0,1fr)_250px]">
        <aside>
          <nav className="flex gap-2 overflow-x-auto pb-2 lg:sticky lg:top-24 lg:block lg:space-y-2">
            {[
              "Home",
              "Scroll Feed",
              "Search Users",
              "Profile",
              "History",
              "Music Library",
              "Communities",
            ].map((item) => (
              <button
                key={item}
                onClick={() => setSection(item)}
                className={`shrink-0 rounded-xl px-4 py-3 text-left text-sm font-medium lg:w-full ${
                  section === item
                    ? "bg-blue-600/20 text-blue-400"
                    : "text-gray-400 hover:bg-white/5 hover:text-white"
                }`}
              >
                {item === "Home" && "⌂ "}
                {item === "Scroll Feed" && "↕ "}
                {item === "Search Users" && "⌕ "}
                {item === "Profile" && "◉ "}
                {item === "History" && "↺ "}
                {item === "Music Library" && "♫ "}
                {item === "Communities" && "◇ "}
                {item}
              </button>
            ))}
          </nav>
        </aside>

        <section className="min-w-0">
          {message && (
            <div className="mb-5 rounded-xl border border-blue-500/20 bg-blue-500/10 p-3 text-sm text-blue-200">
              {message}
            </div>
          )}

          {section === "Profile" && (
            <div className="rounded-2xl border border-white/10 bg-[#111a2b] p-6">
              <h2 className="mb-6 text-2xl font-bold">Your Profile</h2>

              <div className="mb-6 flex items-center gap-4">
                {profile?.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt="Profile"
                    className="h-20 w-20 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-full bg-blue-600/20 text-3xl font-bold text-blue-400">
                    {(displayName || email).charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <p className="font-semibold">Profile picture</p>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) =>
                      setProfileFile(e.target.files?.[0] ?? null)
                    }
                    className="mt-2 block max-w-full text-xs text-gray-400"
                  />
                </div>
              </div>

              <label className="mb-2 block text-sm text-gray-400">
                Display name
              </label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mb-4 w-full rounded-xl border border-white/10 bg-[#080d19] p-3 outline-none focus:border-blue-500"
                placeholder="Your name"
              />

              <label className="mb-2 block text-sm text-gray-400">
                Username
              </label>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mb-4 w-full rounded-xl border border-white/10 bg-[#080d19] p-3 outline-none focus:border-blue-500"
                placeholder="yourusername"
              />

              <label className="mb-2 block text-sm text-gray-400">
                Bio
              </label>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={4}
                maxLength={250}
                className="mb-4 w-full rounded-xl border border-white/10 bg-[#080d19] p-3 outline-none focus:border-blue-500"
                placeholder="Tell people a little about yourself..."
              />

              <div className="mb-5 flex flex-wrap gap-5 border-y border-white/10 py-4 text-sm text-gray-400">
                <span>
                  <strong className="text-white">
                    {fanStats[userId]?.fans ?? 0}
                  </strong>{" "}
                  Fans
                </span>
                <span>
                  <strong className="text-white">
                    {fanStats[userId]?.fanOf ?? 0}
                  </strong>{" "}
                  Fan of
                </span>
              </div>

              <button
                onClick={saveProfile}
                disabled={saving}
                className="rounded-xl bg-blue-600 px-6 py-3 font-semibold hover:bg-blue-500 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Profile"}
              </button>
            </div>
          )}

          {section === "Public Profile" && publicProfile && (
            <div>
              <button
                onClick={() => setSection("Search Users")}
                className="mb-5 text-sm text-blue-400 hover:text-blue-300"
              >
                ← Back
              </button>
              <div className="rounded-2xl border border-white/10 bg-[#111a2b] p-6">
                <div className="flex flex-wrap items-center gap-4">
                  {publicProfile.avatar_url ? (
                    <img
                      src={publicProfile.avatar_url}
                      alt={publicProfile.display_name || "Profile"}
                      className="h-20 w-20 rounded-full object-cover"
                    />
                  ) : (
                    <div className="flex h-20 w-20 items-center justify-center rounded-full bg-blue-600/20 text-3xl font-bold text-blue-300">
                      {(publicProfile.display_name || publicProfile.username || "R").charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="text-2xl font-bold">
                      {publicProfile.display_name || "RAPTER user"}
                    </h2>
                    <p className="text-sm text-gray-400">
                      {publicProfile.username ? `@${publicProfile.username}` : "No username"}
                    </p>
                  </div>
                </div>
                {publicProfile.bio && (
                  <p className="mt-5 whitespace-pre-wrap text-sm leading-6 text-gray-300">
                    {publicProfile.bio}
                  </p>
                )}
                <div className="mt-5 flex flex-wrap gap-6 border-t border-white/10 pt-4 text-sm text-gray-400">
                  <span>
                    <strong className="text-white">
                      {posts.filter((post) => post.user_id === publicProfile.id).length}
                    </strong>{" "}
                    Posts
                  </span>
                  <span>
                    <strong className="text-white">
                      {fanStats[publicProfile.id]?.fans ?? 0}
                    </strong>{" "}
                    Fans
                  </span>
                  <span>
                    <strong className="text-white">
                      {fanStats[publicProfile.id]?.fanOf ?? 0}
                    </strong>{" "}
                    Fan of
                  </span>
                </div>

                {publicProfile.id !== userId && (
                  <button
                    onClick={() => toggleFan(publicProfile.id)}
                    disabled={fanLoading.includes(publicProfile.id)}
                    className={`mt-5 rounded-xl px-6 py-3 text-sm font-semibold transition disabled:opacity-50 ${
                      fanOfIds.includes(publicProfile.id)
                        ? "border border-white/20 bg-white/10 text-white hover:bg-red-500/20 hover:text-red-300"
                        : "bg-blue-600 text-white hover:bg-blue-500"
                    }`}
                  >
                    {fanLoading.includes(publicProfile.id)
                      ? "Please wait..."
                      : fanOfIds.includes(publicProfile.id)
                        ? "You're a Fan · Remove Fan"
                        : "＋ Become a Fan"}
                  </button>
                )}

                {publicProfile.id === userId && (
                  <button
                    onClick={() => setSection("Profile")}
                    className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold"
                  >
                    Edit profile
                  </button>
                )}
              </div>

              <h3 className="mb-4 mt-7 text-xl font-bold">Posts</h3>
              <div className="space-y-4">
                {posts.filter((post) => post.user_id === publicProfile.id).map((post) => (
                  <article key={post.id} className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">
                    {post.content && (
                      <p className="whitespace-pre-wrap text-sm leading-7 text-gray-200">{post.content}</p>
                    )}
                    {post.image_url && (
                      <img src={post.image_url} alt="Post" className="mt-4 max-h-[500px] w-full rounded-xl object-contain" />
                    )}
                    {post.music_title && (
                      <div className="mt-4 flex items-center gap-3 rounded-xl border border-white/10 bg-[#080d19] p-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 text-blue-300">♫</div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{post.music_title}</p>
                          <p className="truncate text-xs text-gray-400">{post.music_artist || "RAPTER Music"}</p>
                        </div>
                        <button onClick={() => togglePostMusic(post)} disabled={!post.audio_url} className="rounded-full bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
                          {activeAudioPostId === post.id ? "Pause" : "Play"}
                        </button>
                        <audio
                          ref={(element) => { audioRefs.current[post.id] = element; }}
                          src={post.audio_url || undefined}
                          preload="none"
                          onPlay={() => setActiveAudioPostId(post.id)}
                          onPause={() => setActiveAudioPostId((current) => current === post.id ? null : current)}
                          onEnded={() => setActiveAudioPostId((current) => current === post.id ? null : current)}
                          className="hidden"
                        />
                      </div>
                    )}
                    <div className="mt-4 flex gap-5 border-t border-white/10 pt-3 text-sm text-gray-400">
                      <span>♥ {post.like_count ?? 0} likes</span>
                      <button onClick={() => setOpenCommentsPostId(post.id)} className="hover:text-white">
                        ◯ {(post.comments ?? []).length} comments
                      </button>
                      <span className="ml-auto">{formatDate(post.created_at)}</span>
                    </div>
                  </article>
                ))}
                {posts.filter((post) => post.user_id === publicProfile.id).length === 0 && (
                  <p className="rounded-xl border border-white/10 bg-[#111a2b] p-8 text-center text-gray-400">
                    No posts yet.
                  </p>
                )}
              </div>
            </div>
          )}

          {section === "Music Library" && (
            <div className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold">RAPTER Music Library</h2>
                  <p className="mt-1 text-sm text-gray-400">Preview licensed tracks and attach them to your posts.</p>
                </div>
                <button onClick={() => setSection("Home")} className="rounded-lg border border-white/10 px-4 py-2 text-sm hover:bg-white/5">Back to feed</button>
              </div>
              <input
                value={musicSearch}
                onChange={(event) => setMusicSearch(event.target.value)}
                placeholder="Search tracks or artists..."
                aria-label="Search music tracks"
                className="mb-4 w-full rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm outline-none focus:border-blue-500"
              />
              <div className="space-y-3">
                {musicTracks.filter((track) => `${track.title} ${track.artist ?? ""} ${track.genre ?? ""}`.toLowerCase().includes(musicSearch.toLowerCase())).map((track) => (
                  <div key={track.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-[#080d19] p-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{track.title}</p>
                      <p className="text-sm text-gray-400">{track.artist || "Unknown artist"}{track.genre ? ` · ${track.genre}` : ""}</p>
                      <p className="mt-1 text-xs text-gray-500">License: {track.license_name}</p>
                    </div>
                    {track.audio_url ? <audio controls preload="none" src={track.audio_url} className="h-9 max-w-full" /> : <span className="text-xs text-gray-500">Preview unavailable</span>}
                    <button
                      onClick={() => { setSelectedMusicTrack(track); setMusicFile(null); setMusicTitle(""); setMusicArtist(""); setSection("Home"); setMessage(`Selected “${track.title}” for your next post.`); }}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold hover:bg-blue-500"
                    >Use track</button>
                  </div>
                ))}
                {musicTracks.filter((track) => `${track.title} ${track.artist ?? ""} ${track.genre ?? ""}`.toLowerCase().includes(musicSearch.toLowerCase())).length === 0 && (
                  <div className="rounded-xl border border-dashed border-white/15 p-8 text-center">
                    <p className="font-semibold text-gray-200">No tracks in the library yet</p>
                    <p className="mt-2 text-sm text-gray-400">RAPTER's catalog will appear here when licensed audio tracks are added by the library manager.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {section === "Search Users" && (
            <div>
              <h2 className="mb-2 text-3xl font-bold">Find People</h2>
              <p className="mb-5 text-sm text-gray-400">
                Search by display name or username.
              </p>

              <div className="flex gap-2">
                <input
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") searchUsers();
                  }}
                  placeholder="Search people..."
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#111a2b] p-3 outline-none focus:border-blue-500"
                />
                <button
                  onClick={searchUsers}
                  disabled={searching}
                  className="rounded-xl bg-blue-600 px-5 font-semibold disabled:opacity-50"
                >
                  {searching ? "..." : "Search"}
                </button>
              </div>

              <div className="mt-5 rounded-2xl border border-white/10 bg-[#111a2b] p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="font-semibold">Recently searched profiles</h3>
                  {recentSearches.length > 0 && (
                    <button onClick={clearSearchHistory} className="text-xs text-gray-400 hover:text-red-300">
                      Clear history
                    </button>
                  )}
                </div>
                {recentSearches.length > 0 ? (
                  <div className="flex gap-3 overflow-x-auto pb-2">
                    {recentSearches.map((person) => (
                      <button
                        key={person.id}
                        onClick={() => openPublicProfile(person)}
                        className="flex w-28 shrink-0 flex-col items-center gap-2 rounded-xl border border-white/10 bg-[#080d19] p-3 text-center hover:border-blue-500/50"
                      >
                        {person.avatar_url ? (
                          <img src={person.avatar_url} alt={person.display_name || "Profile"} className="h-12 w-12 rounded-full object-cover" />
                        ) : (
                          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-600/20 font-bold text-blue-300">
                            {(person.display_name || person.username || "R").charAt(0).toUpperCase()}
                          </span>
                        )}
                        <span className="w-full truncate text-xs font-medium">{person.display_name || "RAPTER user"}</span>
                        <span className="w-full truncate text-[11px] text-gray-500">{person.username ? `@${person.username}` : "Profile"}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500">Profiles you find in search will appear here.</p>
                )}
              </div>

              <div className="mt-5 space-y-3">
                {searchResults.map((person) => (
                  <div
                    key={person.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openPublicProfile(person)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") openPublicProfile(person);
                    }}
                    className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-[#111a2b] p-4 hover:border-blue-500/50"
                  >
                    {person.avatar_url ? (
                      <img
                        src={person.avatar_url}
                        alt={person.display_name || "User profile"}
                        className="h-11 w-11 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-600/20 font-bold text-blue-400">
                        {(person.display_name || person.username || "?")
                          .charAt(0)
                          .toUpperCase()}
                      </div>
                    )}
                    <div>
                      <p className="font-semibold">
                        {person.display_name || "RAPTER user"}
                      </p>
                      <p className="text-sm text-gray-400">
                        {person.username ? `@${person.username}` : "No username yet"}
                      </p>
                      {person.bio && (
                        <p className="mt-1 text-sm text-gray-400">
                          {person.bio}
                        </p>
                      )}
                    </div>
                  </div>
                ))}

                {searchResults.length === 0 && searchText.trim() !== "" && !searching && (
                  <p className="py-8 text-center text-sm text-gray-500">
                    No matching users found. Try another name.
                  </p>
                )}
              </div>
            </div>
          )}

          {(section === "Home" || section === "History" || section === "Scroll Feed") && (
            <>
              <div className="mb-6">
                <h2 className="text-3xl font-bold">
                  {section === "History" ? "Your Post History" : section === "Scroll Feed" ? "Scroll Feed" : "Your Feed"}
                </h2>
                <p className="mt-1 text-sm text-gray-400">
                  {section === "History"
                    ? "All the posts you have published."
                    : section === "Scroll Feed"
                      ? "A dedicated vertical scrolling experience. Scroll to discover more posts."
                      : "Discover ideas. Share experiences. Build communities."}
                </p>
              </div>

              {section === "Home" && (
                <div className="mb-6 rounded-2xl border border-white/10 bg-[#111a2b] p-5">
                  <h3 className="mb-3 font-semibold">Create a post</h3>
                  <textarea
                    value={postText}
                    onChange={(e) => setPostText(e.target.value)}
                    placeholder="What's happening in your world?"
                    rows={3}
                    className="w-full resize-none rounded-xl border border-white/10 bg-[#080d19] p-4 text-sm outline-none focus:border-blue-500"
                  />

                  {postFile && <p className="mt-2 text-xs text-blue-300">Selected image: {postFile.name}</p>}

                  {selectedMusicTrack && (
                    <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-blue-500/30 bg-blue-500/10 p-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{selectedMusicTrack.title}</p>
                        <p className="text-xs text-gray-400">{selectedMusicTrack.artist || "Unknown artist"} · RAPTER Music Library</p>
                      </div>
                      <button onClick={() => setSelectedMusicTrack(null)} className="text-xs text-red-300">Remove</button>
                    </div>
                  )}

                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-white/10 p-3">
                      <p className="mb-2 text-sm font-semibold">Choose from Music Library</p>
                      <button onClick={() => setSection("Music Library")} className="w-full rounded-lg border border-blue-500/40 px-3 py-2 text-sm text-blue-300 hover:bg-blue-500/10">Browse tracks</button>
                    </div>
                    <div className="rounded-xl border border-white/10 p-3">
                      <p className="mb-2 text-sm font-semibold">Upload your own audio</p>
                      <input type="file" accept="audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav,audio/webm,audio/flac" onChange={(event) => { setMusicFile(event.target.files?.[0] ?? null); setSelectedMusicTrack(null); }} className="block w-full text-xs text-gray-400" />
                      {musicFile && <p className="mt-2 text-xs text-blue-300">{musicFile.name}</p>}
                      <input value={musicTitle} onChange={(event) => setMusicTitle(event.target.value)} placeholder="Audio title" aria-label="Audio title" className="mt-2 w-full rounded-lg border border-white/10 bg-[#080d19] p-2 text-sm" />
                      <input value={musicArtist} onChange={(event) => setMusicArtist(event.target.value)} placeholder="Artist (optional)" aria-label="Audio artist" className="mt-2 w-full rounded-lg border border-white/10 bg-[#080d19] p-2 text-sm" />
                      <p className="mt-1 text-xs text-gray-500">15 MB max. Upload only audio you own or have permission to use.</p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <label className="cursor-pointer rounded-lg border border-white/10 px-4 py-2 text-sm text-gray-300 hover:bg-white/5">
                      Add image
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) =>
                          setPostFile(e.target.files?.[0] ?? null)
                        }
                        className="hidden"
                      />
                    </label>

                    <button
                      onClick={createPost}
                      disabled={saving}
                      className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold hover:bg-blue-500 disabled:opacity-50"
                    >
                      {saving ? "Publishing..." : "Publish"}
                    </button>
                  </div>
                </div>
              )}

              <div className={section === "Scroll Feed" ? "h-[calc(100vh-230px)] min-h-[520px] snap-y snap-mandatory space-y-5 overflow-y-auto overscroll-contain rounded-2xl pr-2" : "space-y-5"}>
                {visiblePosts.map((post) => (
                  <article
                    key={post.id}
                    className={section === "Scroll Feed"
                      ? "min-h-[calc(100vh-250px)] snap-start rounded-2xl border border-white/10 bg-[#111a2b] p-5"
                      : "rounded-2xl border border-white/10 bg-[#111a2b] p-5"}
                  >
                    <div className="flex items-center gap-3">
                      {post.author?.avatar_url ? (
                        <img
                          src={post.author.avatar_url}
                          alt={post.author.display_name || "User profile"}
                          onClick={() => post.author && openPublicProfile(post.author)}
                          className="h-11 w-11 cursor-pointer rounded-full object-cover"
                        />
                      ) : (
                        <div
                          onClick={() => post.author && openPublicProfile(post.author)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              post.author && openPublicProfile(post.author);
                            }
                          }}
                          className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-blue-600/20 font-bold text-blue-400"
                        >
                          {(post.author?.display_name ||
                            post.author?.username ||
                            "R")
                            .charAt(0)
                            .toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <button
                          onClick={() => post.author && openPublicProfile(post.author)}
                          className="text-left font-semibold hover:text-blue-300"
                        >
                          {post.author?.display_name || "RAPTER user"}
                        </button>
                        <p className="text-xs text-gray-500">
                          {post.author?.username
                            ? `@${post.author.username} · `
                            : ""}
                          {formatDate(post.created_at)}
                        </p>
                      </div>

                      {post.user_id === userId && (
                        <button
                          onClick={() => deletePost(post.id)}
                          className="ml-auto text-sm text-red-400 hover:text-red-300"
                        >
                          Delete
                        </button>
                      )}
                    </div>

                    {post.content && (
                      <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-gray-200">
                        {post.content}
                      </p>
                    )}

                    {post.image_url && (
                      <img
                        src={post.image_url}
                        alt="Post image"
                        className={section === "Scroll Feed"
                          ? "mt-4 max-h-[58vh] w-full rounded-xl object-contain"
                          : "mt-4 max-h-[500px] w-full rounded-xl object-contain"}
                      />
                    )}

                    {post.music_title && (
                      <div className="mt-4 flex items-center gap-3 rounded-xl border border-white/10 bg-[#080d19] p-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 text-blue-300">♫</div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{post.music_title}</p>
                          <p className="truncate text-xs text-gray-400">{post.music_artist || "RAPTER Music"}</p>
                        </div>
                        <button onClick={() => togglePostMusic(post)} disabled={!post.audio_url} className="rounded-full bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
                          {activeAudioPostId === post.id ? "Pause" : "Play"}
                        </button>
                        <audio
                          ref={(element) => { audioRefs.current[post.id] = element; }}
                          src={post.audio_url || undefined}
                          preload="none"
                          onPlay={() => setActiveAudioPostId(post.id)}
                          onPause={() => setActiveAudioPostId((current) => current === post.id ? null : current)}
                          onEnded={() => setActiveAudioPostId((current) => current === post.id ? null : current)}
                          className="hidden"
                        />
                      </div>
                    )}

                    <div className="mt-5 flex gap-6 border-t border-white/10 pt-4 text-sm text-gray-400">
                      <button
                        onClick={() => toggleLike(post.id)}
                        disabled={liking.includes(post.id)}
                        aria-pressed={liked.includes(post.id)}
                        className={
                          liked.includes(post.id)
                            ? "text-blue-400"
                            : "hover:text-white"
                        }
                      >
                        {liked.includes(post.id) ? "♥" : "♡"}{" "}
                        {liked.includes(post.id) ? "Liked" : "Like"}{" "}
                        ({post.like_count ?? 0})
                      </button>
                      <button
                        onClick={() => setOpenCommentsPostId(post.id)}
                        className="hover:text-white"
                      >
                        ◯ {(post.comments ?? []).length}{" "}
                        {(post.comments ?? []).length === 1 ? "Comment" : "Comments"}
                      </button>
                    </div>
                  </article>
                ))}

                {visiblePosts.length === 0 && (
                  <div className="rounded-2xl border border-white/10 bg-[#111a2b] p-8 text-center text-gray-400">
                    {section === "History"
                      ? "You haven't published any posts yet."
                      : "No posts yet. Be the first to share something!"}
                  </div>
                )}
              </div>
            </>
          )}

          {section === "Communities" && (
            <div className="space-y-5">
              {selectedCommunityId ? (() => {
                const community = communities.find((item) => item.id === selectedCommunityId);
                if (!community) return <div className="rounded-2xl border border-white/10 bg-[#111a2b] p-6">Community not found. <button onClick={() => setSelectedCommunityId(null)} className="ml-2 text-blue-400">Back</button></div>;
                const communityPosts = posts.filter((post) => post.community_id === community.id);
                return (
                  <>
                    <button onClick={() => setSelectedCommunityId(null)} className="text-sm text-blue-400 hover:text-blue-300">← All communities</button>
                    <div className="rounded-2xl border border-white/10 bg-[#111a2b] p-6">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs uppercase tracking-widest text-blue-400">RAPTER COMMUNITY</p>
                          <h2 className="mt-2 break-words text-2xl font-bold">{community.name}</h2>
                          <p className="mt-1 text-sm text-gray-400">{community.member_count} members · /{community.slug}</p>
                          {community.description && <p className="mt-3 whitespace-pre-wrap text-sm text-gray-300">{community.description}</p>}
                        </div>
                        {community.role === "owner" ? (
                          <span className="rounded-full bg-blue-500/15 px-3 py-2 text-xs text-blue-300">Community owner</span>
                        ) : community.is_member ? (
                          <button disabled={communityActionId === community.id} onClick={() => leaveCommunity(community.id)} className="rounded-xl border border-white/10 px-4 py-2 text-sm text-gray-300 hover:bg-white/5 disabled:opacity-50">{communityActionId === community.id ? "Please wait..." : "Leave community"}</button>
                        ) : (
                          <button disabled={communityActionId === community.id} onClick={() => joinCommunity(community.id)} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold hover:bg-blue-500 disabled:opacity-50">{communityActionId === community.id ? "Joining..." : "Join community"}</button>
                        )}
                      </div>
                    </div>
                    {community.is_member && (
                      <div className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">
                        <h3 className="mb-3 font-semibold">Share with this community</h3>
                        <textarea value={communityPostText} onChange={(event) => setCommunityPostText(event.target.value)} rows={3} maxLength={3000} placeholder="Share an idea with community members..." className="w-full resize-y rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm outline-none focus:border-blue-500" />
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-3">
                            <label className="cursor-pointer rounded-lg border border-white/10 px-3 py-2 text-xs text-gray-300 hover:bg-white/5">＋ Add image<input type="file" accept="image/*" className="hidden" onChange={(event) => setCommunityPostFile(event.target.files?.[0] ?? null)} /></label>
                            {communityPostFile && <span className="max-w-48 truncate text-xs text-blue-300">{communityPostFile.name}</span>}
                            <span className="text-xs text-gray-500">{communityPostText.length}/3000</span>
                          </div>
                          <button disabled={communityPostSaving || (!communityPostText.trim() && !communityPostFile)} onClick={createCommunityPost} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold hover:bg-blue-500 disabled:opacity-50">{communityPostSaving ? "Publishing..." : "Publish post"}</button>
                        </div>
                      </div>
                    )}
                    <div className="space-y-3">
                      <h3 className="text-lg font-semibold">Community discussions</h3>
                      {communityPosts.map((post) => (
                        <article key={post.id} className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">
                          <div className="mb-3 flex items-center gap-3">
                            {post.author?.avatar_url ? <img src={post.author.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" /> : <div className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-600/20 font-bold text-blue-300">{(post.author?.display_name || post.author?.username || "R").charAt(0).toUpperCase()}</div>}
                            <div className="min-w-0"><p className="text-sm font-semibold">{post.author?.display_name || post.author?.username || "RAPTER member"}</p><p className="text-xs text-gray-500">{formatDate(post.created_at)}</p></div>
                          </div>
                          {post.content && <p className="whitespace-pre-wrap break-words text-sm leading-6 text-gray-200">{post.content}</p>}
                          {post.image_url && <img src={post.image_url} alt="Community post" className="mt-3 max-h-[480px] w-full rounded-xl object-contain" />}
                        </article>
                      ))}
                      {communityPosts.length === 0 && <div className="rounded-2xl border border-white/10 bg-[#111a2b] p-8 text-center text-sm text-gray-400">{community.is_member ? "No discussions yet. Start the conversation!" : "Join this community to participate in discussions."}</div>}
                    </div>
                  </>
                );
              })() : (
                <>
                  <div className="rounded-2xl border border-white/10 bg-[#111a2b] p-6">
                    <h2 className="text-2xl font-bold">Discover communities</h2>
                    <p className="mt-2 text-sm text-gray-400">Find your people, share ideas, and build something together.</p>
                    <div className="mt-5 grid gap-3 sm:grid-cols-2">
                      <input value={communityName} onChange={(event) => setCommunityName(event.target.value)} maxLength={60} placeholder="Community name" className="rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm outline-none focus:border-blue-500" />
                      <input value={communityDescription} onChange={(event) => setCommunityDescription(event.target.value)} maxLength={500} placeholder="Short description (optional)" className="rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm outline-none focus:border-blue-500" />
                    </div>
                    <button disabled={creatingCommunity || communityName.trim().length < 3} onClick={createCommunity} className="mt-3 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold hover:bg-blue-500 disabled:opacity-50">{creatingCommunity ? "Creating..." : "＋ Create community"}</button>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {communities.map((community) => (
                      <article key={community.id} className="flex flex-col rounded-2xl border border-white/10 bg-[#111a2b] p-5">
                        <div className="flex-1">
                          <p className="text-xs uppercase tracking-widest text-blue-400">COMMUNITY</p>
                          <h3 className="mt-2 text-lg font-bold">{community.name}</h3>
                          <p className="mt-1 text-xs text-gray-500">{community.member_count} members · /{community.slug}</p>
                          {community.description && <p className="mt-3 line-clamp-3 text-sm text-gray-400">{community.description}</p>}
                        </div>
                        <div className="mt-5 flex flex-wrap items-center gap-2">
                          <button onClick={() => setSelectedCommunityId(community.id)} className="rounded-xl border border-white/10 px-4 py-2 text-sm hover:bg-white/5">Open community</button>
                          {community.is_member ? <span className="text-xs text-emerald-300">{community.role === "owner" ? "Owner" : "Joined"}</span> : <button disabled={communityActionId === community.id} onClick={() => joinCommunity(community.id)} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold hover:bg-blue-500 disabled:opacity-50">{communityActionId === community.id ? "Joining..." : "Join"}</button>}
                        </div>
                      </article>
                    ))}
                  </div>
                  {communities.length === 0 && <div className="rounded-2xl border border-white/10 bg-[#111a2b] p-8 text-center text-sm text-gray-400">No communities yet. Create the first one!</div>}
                </>
              )}
            </div>
          )}
        </section>

        <aside className="hidden space-y-5 lg:block">
          <div className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">
            <h3 className="font-bold">Your Account</h3>
            <p className="mt-3 break-all text-sm text-gray-400">{email}</p>
            <button
              onClick={() => setSection("Profile")}
              className="mt-4 text-sm text-blue-400 hover:text-blue-300"
            >
              Edit profile →
            </button>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">
            <h3 className="font-bold">Your Communities</h3>
            <p className="mt-3 text-sm text-gray-400">
              Find people who share your interests.
            </p>
            {communities.filter((community) => community.is_member).slice(0, 5).map((community) => (
              <button key={community.id} onClick={() => { setSection("Communities"); setSelectedCommunityId(community.id); }} className="mt-4 block w-full truncate text-left text-sm text-gray-300 hover:text-blue-300">
                ◈ {community.name}
              </button>
            ))}
            {communities.every((community) => !community.is_member) && (
              <button onClick={() => setSection("Communities")} className="mt-4 text-sm text-blue-400">Discover communities →</button>
            )}
          </div>

          <div className="rounded-2xl border border-blue-500/20 bg-blue-500/5 p-5">
            <p className="font-bold text-blue-400">RAPTER Experiences</p>
            <p className="mt-2 text-sm leading-6 text-gray-400">
              Polls, challenges and collaborative stories are coming.
            </p>
          </div>
        </aside>
      </div>

      {openCommentsPostId && (() => {
        const activePost = posts.find((post) => post.id === openCommentsPostId);
        if (!activePost) return null;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setOpenCommentsPostId(null);
              }
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="comments-dialog-title"
              className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#111a2b] shadow-2xl"
            >
              <header className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                <div>
                  <h2 id="comments-dialog-title" className="text-lg font-bold text-white">
                    Comments
                  </h2>
                  <p className="text-xs text-gray-400">
                    {(activePost.comments ?? []).length}{" "}
                    {(activePost.comments ?? []).length === 1 ? "comment" : "comments"}
                  </p>
                </div>
                <button
                  onClick={() => setOpenCommentsPostId(null)}
                  aria-label="Close comments"
                  className="rounded-lg px-3 py-2 text-xl text-gray-400 hover:bg-white/10 hover:text-white"
                >
                  ×
                </button>
              </header>

              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                {(activePost.comments ?? []).map((comment) => (
                  <div key={comment.id} className="flex items-start gap-3">
                    {comment.author?.avatar_url ? (
                      <img
                        src={comment.author.avatar_url}
                        alt={comment.author.display_name || "Commenter"}
                        onClick={() => comment.author && openPublicProfile(comment.author)}
                        className="h-9 w-9 shrink-0 cursor-pointer rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600/20 text-sm font-bold text-blue-300">
                        {(comment.author?.display_name ||
                          comment.author?.username ||
                          "R")
                          .charAt(0)
                          .toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 rounded-xl bg-[#080d19] px-3 py-3">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <button
                          onClick={() => comment.author && openPublicProfile(comment.author)}
                          className="text-left text-sm font-semibold text-gray-200 hover:text-blue-300"
                        >
                          {comment.author?.display_name || "RAPTER user"}
                        </button>
                        {comment.author?.username && (
                          <span className="text-xs text-gray-500">
                            @{comment.author.username}
                          </span>
                        )}
                        <span className="text-xs text-gray-600">
                          {formatDate(comment.created_at)}
                        </span>
                        {comment.user_id === userId && (
                          <button
                            onClick={() => removeComment(comment.id, activePost.id)}
                            disabled={deletingComment.includes(comment.id)}
                            className="ml-auto text-xs text-red-400 hover:text-red-300 disabled:opacity-50"
                          >
                            {deletingComment.includes(comment.id)
                              ? "Deleting..."
                              : "Delete"}
                          </button>
                        )}
                      </div>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-gray-300">
                        {comment.content}
                      </p>
                    </div>
                  </div>
                ))}

                {(activePost.comments ?? []).length === 0 && (
                  <div className="py-12 text-center">
                    <p className="font-medium text-gray-300">No comments yet</p>
                    <p className="mt-1 text-sm text-gray-500">
                      Start the conversation.
                    </p>
                  </div>
                )}
              </div>

              <div className="border-t border-white/10 bg-[#0d1525] p-4">
                <div className="flex items-end gap-2">
                  <textarea
                    value={commentDrafts[activePost.id] ?? ""}
                    onChange={(event) =>
                      setCommentDrafts((current) => ({
                        ...current,
                        [activePost.id]: event.target.value.slice(0, 1000),
                      }))
                    }
                    onKeyDown={(event) => {
                      if (
                        event.key === "Enter" &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault();
                        submitComment(activePost.id);
                      }
                    }}
                    rows={2}
                    maxLength={1000}
                    placeholder="Write a comment..."
                    aria-label="Write a comment"
                    className="min-w-0 flex-1 resize-y rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm text-white outline-none focus:border-blue-500"
                  />
                  <button
                    onClick={() => submitComment(activePost.id)}
                    disabled={
                      commenting.includes(activePost.id) ||
                      !(commentDrafts[activePost.id] ?? "").trim()
                    }
                    className="rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {commenting.includes(activePost.id) ? "Sending..." : "Send"}
                  </button>
                </div>
                <p className="mt-2 text-right text-xs text-gray-600">
                  {(commentDrafts[activePost.id] ?? "").length}/1000 · Enter to send, Shift+Enter for a new line
                </p>
              </div>
            </section>
          </div>
        );
      })()}
    </main>
  );
}
