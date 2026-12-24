import { redirect } from "next/navigation";

export default function Home() {
  redirect("/login");
}
"use client";

import { useCallback, useEffect, useState } from "react";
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

type Post = {
  id: string;
  user_id: string;
  content: string | null;
  image_path: string | null;
  created_at: string;
  author?: Profile;
  image_url?: string;
  like_count?: number;
  comments?: Comment[];
};

type FanRow = {
  fan_id: string;
  creator_id: string;
};

const BUCKET = "rapter-media";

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
  const [profileFile, setProfileFile] = useState<File | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");

  const [searchText, setSearchText] = useState("");
  const [searchResults, setSearchResults] = useState<Profile[]>([]);
  const [searching, setSearching] = useState(false);

  const [liked, setLiked] = useState<string[]>([]);
  const [liking, setLiking] = useState<string[]>([]);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commenting, setCommenting] = useState<string[]>([]);
  const [deletingComment, setDeletingComment] = useState<string[]>([]);
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(null);
  const [publicProfile, setPublicProfile] = useState<Profile | null>(null);

  // Fan system state:
  // fanOfIds contains the creators that the current user is a fan of.
  const [fanStats, setFanStats] = useState<
    Record<string, { fans: number; fanOf: number }>
  >({});
  const [fanOfIds, setFanOfIds] = useState<string[]>([]);
  const [fanLoading, setFanLoading] = useState<string[]>([]);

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

        return {
          ...post,
          author,
          image_url: imageUrl,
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

  async function createPost() {
    if (!postText.trim() && !postFile) {
      setMessage("Write something or choose an image first.");
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      let imagePath: string | null = null;

      if (postFile) {
        imagePath = await uploadImage(postFile, "posts");
      }

      const { error } = await supabase.from("posts").insert({
        user_id: userId,
        content: postText.trim(),
        image_path: imagePath,
      });

      if (error) throw error;

      setPostText("");
      setPostFile(null);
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
    }

    setSearching(false);
  }

  async function deletePost(postId: string) {
    if (!window.confirm("Delete this post permanently?")) return;

    const { error } = await supabase
      .from("posts")
      .delete()
      .eq("id", postId)
      .eq("user_id", userId);

    if (error) {
      setMessage("Could not delete post: " + error.message);
    } else {
      setPosts((current) => current.filter((post) => post.id !== postId));
      setMessage("Post deleted.");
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
      ? posts.filter((post) => post.user_id === userId)
      : posts;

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
              "Search Users",
              "Profile",
              "History",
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
                {item === "Search Users" && "⌕ "}
                {item === "Profile" && "◉ "}
                {item === "History" && "↺ "}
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

          {(section === "Home" || section === "History") && (
            <>
              <div className="mb-6">
                <h2 className="text-3xl font-bold">
                  {section === "History" ? "Your Post History" : "Your Feed"}
                </h2>
                <p className="mt-1 text-sm text-gray-400">
                  {section === "History"
                    ? "All the posts you have published."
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

                  {postFile && (
                    <p className="mt-2 text-xs text-blue-300">
                      Selected image: {postFile.name}
                    </p>
                  )}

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

              <div className="space-y-5">
                {visiblePosts.map((post) => (
                  <article
                    key={post.id}
                    className="rounded-2xl border border-white/10 bg-[#111a2b] p-5"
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
                        className="mt-4 max-h-[500px] w-full rounded-xl object-contain"
                      />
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
            <div className="rounded-2xl border border-white/10 bg-[#111a2b] p-6">
              <h2 className="text-3xl font-bold">Communities</h2>
              <p className="mt-3 text-gray-400">
                Community creation and joining are coming next.
              </p>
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
            {["Technology", "Creative Minds", "Gaming", "Science"].map(
              (name) => (
                <div key={name} className="mt-4 text-sm text-gray-300">
                  ◈ {name}
                </div>
              )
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
