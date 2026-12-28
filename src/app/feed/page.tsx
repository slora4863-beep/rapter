"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { createClient } from "@supabase/supabase-js";


type Profile = {
  id: string;
  display_name: string | null;
  username: string | null;
  bio: string | null;
  avatar_path: string | null;
  cover_image_path?: string | null;
  profile_theme?: string | null;
  website_url?: string | null;
  featured_post_id?: string | null;
  is_private?: boolean;
  avatar_url?: string;
  cover_url?: string;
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
  music_storage_path?: string | null;
  music_title?: string | null;
  music_artist?: string | null;
  community_id?: string | null;
  created_at: string;
  author?: Profile;
  image_url?: string;
  audio_url?: string;
  like_count?: number;
  view_count?: number;
  comments?: Comment[];
};

type Conversation = { id:string; user_one:string; user_two:string; created_at:string; last_message_at:string; otherProfile?:Profile };
type DirectMessage = { id:string; conversation_id:string; sender_id:string; message_type:"text"|"post"|"image"|"song"; content:string|null; shared_post_id:string|null; attachment_path?:string|null; attachment_name?:string|null; attachment_url?:string; created_at:string; read_at:string|null };
type ActivityNotification = { id:string; recipient_id:string; actor_id:string; type:string; post_id:string|null; read_at:string|null; created_at:string; actor?:Profile };
type FanRequest = { id: string; requester_id: string; creator_id: string; created_at: string; requester?: Profile };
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
};
type DiscussionReply = { id: string; discussion_id: string; author_id: string; content: string; created_at: string; author?: Profile };
type CommunityDiscussion = { id: string; community_id: string; author_id: string; title: string; content: string; is_announcement: boolean; is_pinned: boolean; created_at: string; author?: Profile; replies: DiscussionReply[] };

const BUCKET = "rapter-media";

// Convert common file-sharing links into URLs that point at the actual media file.
function getMuseumMediaUrl(value: string): string {
  const raw = value.trim();
  try {
    const url = new URL(raw);
    if (url.hostname === "drive.google.com") {
      const pathParts = url.pathname.split("/").filter(Boolean);
      const fileIndex = pathParts.indexOf("d");
      const fileId = (fileIndex >= 0 ? pathParts[fileIndex + 1] : null) || url.searchParams.get("id");
      if (fileId) return `https://drive.google.com/uc?export=view&id=${encodeURIComponent(fileId)}`;
    }
    if (url.hostname === "dropbox.com" || url.hostname === "www.dropbox.com") {
      url.searchParams.set("raw", "1");
      url.searchParams.delete("dl");
      return url.toString();
    }
    return url.toString();
  } catch {
    return raw;
  }
}

// Generate temporary URLs for profile pictures stored in the private bucket.
async function addAvatarUrls(items: Profile[]): Promise<Profile[]> {
  return Promise.all(items.map(async (person) => {
    const [avatar, cover] = await Promise.all([
      person.avatar_path ? supabase.storage.from(BUCKET).createSignedUrl(person.avatar_path, 3600) : Promise.resolve({ data: null, error: null }),
      person.cover_image_path ? supabase.storage.from(BUCKET).createSignedUrl(person.cover_image_path, 3600) : Promise.resolve({ data: null, error: null }),
    ]);
    if (avatar.error) console.error("Could not load profile picture:", avatar.error.message);
    if (cover.error) console.error("Could not load profile cover:", cover.error.message);
    return { ...person, avatar_url: avatar.data?.signedUrl ?? "", cover_url: cover.data?.signedUrl ?? "" };
  }));
}

export default function HomePage() {
  const router = useRouter();

  const [userId, setUserId] = useState("");
  const [email, setEmail] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [showAllFeedPosts, setShowAllFeedPosts] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [fanList, setFanList] = useState<Profile[]>([]);
  const [fanListTitle, setFanListTitle] = useState("");
  const [fanListLoading, setFanListLoading] = useState(false);
  const [section, setSection] = useState("Home");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [postText, setPostText] = useState("");
  const [postFile, setPostFile] = useState<File | null>(null);
  const [postAudioFile, setPostAudioFile] = useState<File | null>(null);
  const [musicTitle, setMusicTitle] = useState("");
  const [musicArtist, setMusicArtist] = useState("");
  const [viewedPostIds, setViewedPostIds] = useState<string[]>([]);
  const [profileFile, setProfileFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [profileTheme, setProfileTheme] = useState("midnight");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [featuredPostId, setFeaturedPostId] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [incomingFanRequests, setIncomingFanRequests] = useState<FanRequest[]>([]);
  const [outgoingFanRequestIds, setOutgoingFanRequestIds] = useState<string[]>([]);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");

  const [searchText, setSearchText] = useState("");
  const [searchResults, setSearchResults] = useState<Profile[]>([]);
  const [communitySearchResults, setCommunitySearchResults] = useState<Community[]>([]);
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
  const [communities, setCommunities] = useState<Community[]>([]);
  const [communityMemberIds, setCommunityMemberIds] = useState<string[]>([]);
  const [communityRoleById, setCommunityRoleById] = useState<Record<string, string>>({});
  const [selectedCommunity, setSelectedCommunity] = useState<Community | null>(null);
  const [communityName, setCommunityName] = useState("");
  const [communityDescription, setCommunityDescription] = useState("");
  const [communityLoading, setCommunityLoading] = useState(false);
  const [communitiesLoading, setCommunitiesLoading] = useState(false);
  const [communityDiscussions, setCommunityDiscussions] = useState<CommunityDiscussion[]>([]);
  const [discussionsLoading, setDiscussionsLoading] = useState(false);
  const [discussionTitle, setDiscussionTitle] = useState("");
  const [discussionDraft, setDiscussionDraft] = useState("");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [discussionSubmitting, setDiscussionSubmitting] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState("");
  const [conversationMessages, setConversationMessages] = useState<DirectMessage[]>([]);
  const [selectedMessageIds, setSelectedMessageIds] = useState<string[]>([]);
  const [deletingSelectedMessages, setDeletingSelectedMessages] = useState(false);
  const [dmDraft, setDmDraft] = useState("");
  const [sharePostTargetId, setSharePostTargetId] = useState<string | null>(null);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [activityItems, setActivityItems] = useState<ActivityNotification[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [unreadByConversation, setUnreadByConversation] = useState<Record<string, number>>({});
  const [capsules, setCapsules] = useState<Array<{id:string;owner_id:string;title:string;message:string;unlock_at:string;community_id:string|null;created_at:string}>>([]);
  const [capsuleTitle, setCapsuleTitle] = useState("");
  const [capsuleMessage, setCapsuleMessage] = useState("");
  const [capsuleUnlockAt, setCapsuleUnlockAt] = useState("");
  const [capsuleCommunityId, setCapsuleCommunityId] = useState("");
  const [capsuleSaving, setCapsuleSaving] = useState(false);
  const [mysteryEnabled, setMysteryEnabled] = useState(false);
  const [mysteryInterestsText, setMysteryInterestsText] = useState("");
  const [mysteryMatches, setMysteryMatches] = useState<Array<{match_token:string;shared_interests:string[]}>>([]);
  const [mysteryRequests, setMysteryRequests] = useState<Array<{request_id:string;direction:string;shared_interests:string[];status:string;created_at:string;revealed_user_id:string|null}>>([]);
  const [mysteryLoading, setMysteryLoading] = useState(false);
  const [mysteryBusyId, setMysteryBusyId] = useState("");
  const [parallelLives, setParallelLives] = useState<Array<{id:string;creator_id:string;title:string;premise:string;created_at:string}>>([]);
  const [parallelBranches, setParallelBranches] = useState<Array<{id:string;story_id:string;parent_branch_id:string|null;author_id:string;content:string;created_at:string}>>([]);
  const [parallelTitle, setParallelTitle] = useState("");
  const [parallelPremise, setParallelPremise] = useState("");
  const [parallelDrafts, setParallelDrafts] = useState<Record<string,string>>({});
  const [parallelParents, setParallelParents] = useState<Record<string,string>>({});
  const [parallelSaving, setParallelSaving] = useState(false);
  const [museums, setMuseums] = useState<Array<{id:string;owner_id:string;title:string;description:string;created_at:string;is_private:boolean}>>([]);
  const [museumTab, setMuseumTab] = useState<"discover" | "mine">("discover");
  const [museumSearch, setMuseumSearch] = useState("");
  const [selectedMuseumId, setSelectedMuseumId] = useState<string | null>(null);
  const [museumItems, setMuseumItems] = useState<Array<{id:string;museum_id:string;owner_id:string;title:string;description:string;image_url:string|null;content_type:"image"|"music"|"post";media_url:string|null;post_id:string|null;created_at:string;media_display_url?:string}>>([]);
  const [museumTitle, setMuseumTitle] = useState("");
  const [museumDescription, setMuseumDescription] = useState("");
  const [museumItemDrafts, setMuseumItemDrafts] = useState<Record<string,{title:string;description:string;content_type:"image"|"music"|"post";media_url:string;post_id:string}>>({});
  const [museumSaving, setMuseumSaving] = useState(false);
  const [museumFiles, setMuseumFiles] = useState<Record<string, File | null>>({});
  const [expandedMuseumExhibit, setExpandedMuseumExhibit] = useState<{ museumId: string; index: number } | null>(null);
  const [showMuseumShareOptions, setShowMuseumShareOptions] = useState(false);
  const [sharingToMuseum, setSharingToMuseum] = useState(false);
  const [brokenMuseumMediaIds, setBrokenMuseumMediaIds] = useState<string[]>([]);


  const visibleMuseums = useMemo(() => museums.filter((museum) => {
    const matchesTab = museumTab === "discover" ? !museum.is_private : museum.owner_id === userId;
    const matchesSearch = !museumSearch.trim() || `${museum.title} ${museum.description}`.toLowerCase().includes(museumSearch.trim().toLowerCase());
    return matchesTab && matchesSearch && (!selectedMuseumId || museum.id === selectedMuseumId);
  }), [museums, museumTab, museumSearch, selectedMuseumId, userId]);

  const discoverPosts = useMemo(() => {
    if (posts.length <= 12) return posts;

    // Shuffle once when posts change, prioritizing different creators.
    const shuffled = [...posts];
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
    }

    const selected: Post[] = [];
    const seenAuthors = new Set<string>();
    for (const post of shuffled) {
      if (!seenAuthors.has(post.user_id)) {
        selected.push(post);
        seenAuthors.add(post.user_id);
      }
      if (selected.length === 12) break;
    }
    if (selected.length < 12) {
      for (const post of shuffled) {
        if (!selected.some((item) => item.id === post.id)) selected.push(post);
        if (selected.length === 12) break;
      }
    }
    return selected;
  }, [posts]);


  function openPublicProfile(person: Profile) {
    setPublicProfile(person);
    setOpenCommentsPostId(null);
    setSection("Public Profile");
    setMessage("");
  }

  const loadData = useCallback(async (uid: string) => {
    // Ensure PostgREST requests carry the signed-in user's JWT, not the anon key role.
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    const activeSession = sessionData.session;
    if (sessionError) throw sessionError;

    if (!activeSession || activeSession.user.id !== uid) {
      setMessage("Your login session is not available. Please sign in again.");
      router.replace("/login");
      return;
    }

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
      setProfileTheme(currentProfile.profile_theme || "midnight");
      setWebsiteUrl(currentProfile.website_url ?? "");
      setFeaturedPostId(currentProfile.featured_post_id ?? "");
      setIsPrivate(Boolean(currentProfile.is_private));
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
        .select("id, display_name, username, bio, avatar_path, cover_image_path, profile_theme, website_url, featured_post_id, is_private")
        .in("id", authorIds);

      profiles = await addAvatarUrls((authorData ?? []) as Profile[]);
    }

    const enrichedPosts = await Promise.all(
      rawPosts.map(async (post) => {
        const author = profiles.find((item) => item.id === post.user_id);
        let imageUrl = "";
        let audioUrl = "";

        if (post.image_path) {
          const { data } = await supabase.storage
            .from(BUCKET)
            .createSignedUrl(post.image_path, 3600);

          imageUrl = data?.signedUrl ?? "";
        }
        if (post.music_storage_path) {
          const { data } = await supabase.storage.from("rapter-audio").createSignedUrl(post.music_storage_path, 3600);
          audioUrl = data?.signedUrl ?? "";
        }
        return { ...post, author, image_url: imageUrl, audio_url: audioUrl };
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
    const { data: viewRows, error: viewError } = await supabase.rpc("get_post_view_counts", { p_post_ids: postIds });
    if (viewError) console.error("Could not load post views:", viewError.message);
    const viewCounts = new Map<string, number>((viewRows ?? []).map((row: { post_id: string; view_count: number }) => [row.post_id, Number(row.view_count)]));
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
          .select("id, display_name, username, bio, avatar_path, cover_image_path, profile_theme, website_url, featured_post_id, is_private")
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
        view_count: viewCounts.get(post.id) ?? 0,
        comments: enrichedComments.filter(
          (comment) => comment.post_id === post.id
        ),
      }))
    );
  }, []);

  const loadCommunities = useCallback(async () => {
    setCommunitiesLoading(true);
    const [{ data: communityRows, error: communityError }, { data: memberRows, error: memberError }] =
      await Promise.all([
        supabase.from("communities").select("*").order("created_at", { ascending: false }),
        supabase.from("community_members").select("community_id, user_id, role"),
      ]);

    if (communityError || memberError) {
      setMessage("Could not load communities: " + (communityError?.message || memberError?.message));
      setCommunities([]);
      setCommunityMemberIds([]);
      setCommunityRoleById({});
      setCommunitiesLoading(false);
      return;
    }

    const memberships = memberRows ?? [];
    const counts = new Map<string, number>();
    for (const row of memberships) {
      counts.set(row.community_id, (counts.get(row.community_id) ?? 0) + 1);
    }

    setCommunityMemberIds(
      memberships.filter((row) => row.user_id === userId).map((row) => row.community_id)
    );
    setCommunityRoleById(Object.fromEntries(memberships.filter(row => row.user_id === userId).map(row => [row.community_id, row.role])));
    setCommunities(
      (communityRows ?? []).map((community) => ({
        ...community,
        member_count: counts.get(community.id) ?? 0,
      })) as Community[]
    );
    setCommunitiesLoading(false);
  }, [userId]);

  useEffect(() => {
    let cancelled = false;

    async function initialize() {
      try {
        const { data, error } = await supabase.auth.getUser();

        if (error || !data.user) {
          router.replace("/login");
          return;
        }

        if (cancelled) return;
        setUserId(data.user.id);
        setEmail(data.user.email ?? "");
        await loadData(data.user.id);
        if (cancelled) return;
        await loadCommunities();
        await loadConversations(data.user.id);
        await loadActivity(data.user.id);
        await loadFanRequests(data.user.id);
        await refreshUnreadMessages(data.user.id);
      } catch (error) {
        console.error("RAPTER initialization failed:", error);
        if (!cancelled) {
          const details = error instanceof Error ? error.message : "Please refresh and try again.";
          setMessage("RAPTER could not load some data: " + details);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void initialize();
    return () => { cancelled = true; };
  }, [router, loadData, loadCommunities]);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel("rapter-live-" + userId)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: "recipient_id=eq." + userId }, () => {
        loadActivity(userId);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, () => {
        // Refresh the feed when a visible post is created, edited, or deleted.
        void loadData(userId);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "post_likes" }, async (payload) => {
        const changedLike = (payload.eventType === "DELETE" ? payload.old : payload.new) as { post_id?: string; user_id?: string };
        if (!changedLike.post_id) return;
        const { data: currentLikes, error } = await supabase
          .from("post_likes")
          .select("post_id, user_id")
          .eq("post_id", changedLike.post_id);
        if (error) {
          console.error("Could not refresh post likes:", error.message);
          return;
        }
        const rows = currentLikes ?? [];
        setPosts((current) => current.map((post) =>
          post.id === changedLike.post_id ? { ...post, like_count: rows.length } : post
        ));
        if (rows.some((like) => like.user_id === userId)) {
          setLiked((current) => current.includes(changedLike.post_id!) ? current : [...current, changedLike.post_id!]);
        } else {
          setLiked((current) => current.filter((id) => id !== changedLike.post_id));
        }
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
        const incoming = payload.new as DirectMessage;
        if (incoming.sender_id === userId) return;
        refreshUnreadMessages(userId);
        if (incoming.conversation_id === activeConversationId) {
          supabase.rpc("mark_rapter_messages_read", { p_conversation_id: incoming.conversation_id })
            .then(() => openConversation(conversations.find((chat) => chat.id === incoming.conversation_id) as Conversation));
        } else {
          loadConversations(userId);
        }
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, () => {
        if (activeConversationId) {
          const current = conversations.find((chat) => chat.id === activeConversationId);
          if (current) openConversation(current);
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [userId, activeConversationId]);

  async function loadConversations(uid:string) {
    setMessagesLoading(true);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const activeSession = sessionData.session;
    if (sessionError) throw sessionError;
      if (!activeSession || activeSession.user.id !== uid) throw new Error("Your login session expired. Please sign in again.");

      const {data,error}=await supabase.from("conversations").select("id,user_one,user_two,created_at,last_message_at").order("last_message_at",{ascending:false});
      if(error) throw error;
      const rows=(data??[]) as Conversation[];
      const ids=[...new Set(rows.map(r=>r.user_one===uid?r.user_two:r.user_one))];
      let people:Profile[]=[];
      if(ids.length){
        const p=await supabase.from("profiles").select("id,display_name,username,bio,avatar_path,cover_image_path,profile_theme,website_url,featured_post_id, is_private").in("id",ids);
        if(p.error) throw p.error;
        people=await addAvatarUrls((p.data??[]) as Profile[]);
      }
      setConversations(rows.map(r=>({...r,otherProfile:people.find(p=>p.id===(r.user_one===uid?r.user_two:r.user_one))})));
    } catch(error) {
      const info = error as { message?: string; details?: string; hint?: string; code?: string };
      const reason = [info?.message, info?.details, info?.hint, info?.code ? "Code: "+info.code : null].filter(Boolean).join(" — ");
      setMessage("Could not load messages: "+(reason || "Please try again."));
      setConversations([]);
    } finally {
      setMessagesLoading(false);
    }
  }

  async function addMessageAttachmentUrls(rows: DirectMessage[]): Promise<DirectMessage[]> {
    return Promise.all(rows.map(async (item) => {
      if (!item.attachment_path || (item.message_type !== "image" && item.message_type !== "song")) return item;
      const bucket = item.message_type === "song" ? "rapter-message-audio" : "rapter-message-media";
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(item.attachment_path, 3600);
      if (error) console.error("Could not create message attachment URL:", error.message);
      return { ...item, attachment_url: data?.signedUrl ?? "" };
    }));
  }

  async function openConversation(conversation:Conversation) {
    setActiveConversationId(conversation.id);setSelectedMessageIds([]);setSection("Messages");setMessagesLoading(true);
    try {
      const {data,error}=await supabase.from("messages")
        .select("id,conversation_id,sender_id,message_type,content,shared_post_id,attachment_path,attachment_name,created_at,read_at")
        .eq("conversation_id",conversation.id).order("created_at",{ascending:true});
      if(error) throw error;
      const { data: hiddenRows, error: hiddenError } = await supabase.from("message_hidden_for_me").select("message_id").eq("conversation_id", conversation.id).eq("user_id", userId);
      if (hiddenError) throw hiddenError;
      const hiddenIds = new Set((hiddenRows ?? []).map(row => row.message_id as string));
      setConversationMessages(await addMessageAttachmentUrls(((data??[]) as DirectMessage[]).filter(item => !hiddenIds.has(item.id))));
      const readResult = await supabase.rpc("mark_rapter_messages_read", { p_conversation_id: conversation.id });
      if (readResult.error) setMessage("Could not mark messages as read: " + readResult.error.message);
      await refreshUnreadMessages(userId);
    } catch(error) {
      setMessage("Could not open conversation: " + (error instanceof Error ? error.message : String(error)));
      setConversationMessages([]);
    } finally {
      setMessagesLoading(false);
    }
  }

  async function startConversation(person:Profile) {
    if(person.id===userId)return;
    setMessage("");setMessagesLoading(true);
    try{
      const lookup=await supabase.from("conversations").select("id,user_one,user_two,created_at,last_message_at").or(`and(user_one.eq.${userId},user_two.eq.${person.id}),and(user_one.eq.${person.id},user_two.eq.${userId})`);
      if(lookup.error)throw lookup.error;
      let row=(lookup.data??[])[0] as Conversation|undefined;
      if(!row){const created=await supabase.from("conversations").insert({user_one:userId,user_two:person.id}).select("id,user_one,user_two,created_at,last_message_at").single();if(created.error)throw created.error;row=created.data as Conversation;}
      const selected={...row,otherProfile:person};
      setConversations(old=>[selected,...old.filter(x=>x.id!==selected.id)]);
      await openConversation(selected);
    }catch(error){setMessage("Could not start a conversation. Messaging is available only between mutual fans. "+(error instanceof Error?error.message:"Please try again."));setMessagesLoading(false);}
  }

  async function deleteSelectedMessages() {
    if (!selectedMessageIds.length || !activeConversationId || deletingSelectedMessages) return;
    setDeletingSelectedMessages(true);
    setMessage("");
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const activeSession = sessionData.session;
      if (!activeSession || activeSession.user.id !== userId) throw new Error("Your login session expired. Please sign in again.");
      const rows = selectedMessageIds.map(messageId => ({ message_id: messageId, conversation_id: activeConversationId, user_id: activeSession.user.id }));
      const { error } = await supabase.from("message_hidden_for_me").upsert(rows, { onConflict: "message_id,user_id", ignoreDuplicates: true });
      if (error) throw error;
      const removed = new Set(selectedMessageIds);
      setConversationMessages(current => current.filter(item => !removed.has(item.id)));
      setSelectedMessageIds([]);
      setMessage("Selected messages were deleted from your chat only.");
    } catch (error) {
      setMessage("Could not delete selected messages: " + (error instanceof Error ? error.message : String(error)));
    } finally {
      setDeletingSelectedMessages(false);
    }
  }

  async function sendDirectMessage() {
    const content=dmDraft.trim();
    if(!content||!activeConversationId||sendingMessage)return;
    setSendingMessage(true);
    setMessage("");
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const activeSession = sessionData.session;
      if (sessionError) throw sessionError;
      if (!activeSession || activeSession.user.id !== userId) {
        router.replace("/login");
        throw new Error("Your login session expired. Please sign in again.");
      }

      const {data,error}=await supabase.from("messages")
        .insert({conversation_id:activeConversationId,sender_id:activeSession.user.id,message_type:"text",content})
        .select("id,conversation_id,sender_id,message_type,content,shared_post_id,attachment_path,attachment_name,created_at,read_at").single();
      if(error) throw error;
      setConversationMessages(old=>[...old,data as DirectMessage]);
      setDmDraft("");
      await loadConversations(activeSession.user.id);
      await refreshUnreadMessages(activeSession.user.id);
    } catch(error) {
      const info = error as { message?: string; details?: string; hint?: string; code?: string };
      const reason = [info?.message, info?.details, info?.hint, info?.code ? "Code: "+info.code : null].filter(Boolean).join(" — ");
      const text = reason || "Please try again.";
      setMessage(text.includes("are_mutual_fans") || text.toLowerCase().includes("row-level security")
        ? "Message could not be sent. Check that both accounts are Fans of each other. "+text
        : "Message could not be sent: "+text);
    } finally {
      setSendingMessage(false);
    }
  }

  async function sendMessageAttachment(file: File, kind: "image" | "song") {
    if (!activeConversationId || sendingMessage) return;
    const isImage = kind === "image";
    const validType = isImage ? file.type.startsWith("image/") : file.type.startsWith("audio/");
    const maxBytes = isImage ? 8 * 1024 * 1024 : 15 * 1024 * 1024;
    if (!validType) {
      setMessage(isImage ? "Choose a valid image file." : "Choose a valid audio file.");
      return;
    }
    if (file.size > maxBytes) {
      setMessage(isImage ? "Images must be 8 MB or smaller." : "Songs must be 15 MB or smaller.");
      return;
    }

    setSendingMessage(true);
    setMessage("");
    let uploadedPath = "";
    const bucket = isImage ? "rapter-message-media" : "rapter-message-audio";
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const activeSession = sessionData.session;
      if (!activeSession || activeSession.user.id !== userId) {
        router.replace("/login");
        throw new Error("Your login session expired. Please sign in again.");
      }

      const extension = file.name.includes(".") ? file.name.split(".").pop()?.toLowerCase() : (isImage ? "jpg" : "mp3");
      uploadedPath = `${activeConversationId}/${activeSession.user.id}/${crypto.randomUUID()}.${extension || (isImage ? "jpg" : "mp3")}`;
      const { error: uploadError } = await supabase.storage.from(bucket).upload(uploadedPath, file, {
        contentType: file.type,
        upsert: false,
      });
      if (uploadError) throw uploadError;

      const { data, error } = await supabase.from("messages").insert({
        conversation_id: activeConversationId,
        sender_id: activeSession.user.id,
        message_type: kind,
        content: null,
        attachment_path: uploadedPath,
        attachment_name: file.name.slice(0, 180),
      }).select("id,conversation_id,sender_id,message_type,content,shared_post_id,attachment_path,attachment_name,created_at,read_at").single();
      if (error) throw error;

      const [messageWithUrl] = await addMessageAttachmentUrls([data as DirectMessage]);
      setConversationMessages(current => [...current, messageWithUrl]);
      await loadConversations(activeSession.user.id);
      await refreshUnreadMessages(activeSession.user.id);
    } catch (error) {
      if (uploadedPath) {
        await supabase.storage.from(bucket).remove([uploadedPath]).catch(() => undefined);
      }
      const reason = error instanceof Error ? error.message : String(error);
      setMessage("Could not send attachment: " + reason);
    } finally {
      setSendingMessage(false);
    }
  }

  async function sharePostInMessage(postId: string, conversationId: string) {
    if (!postId || !conversationId || sendingMessage) return;
    setSendingMessage(true);
    setMessage("");
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const activeSession = sessionData.session;
      if (!activeSession || activeSession.user.id !== userId) {
        router.replace("/login");
        throw new Error("Your login session expired. Please sign in again.");
      }
      const { data, error } = await supabase.from("messages").insert({
        conversation_id: conversationId,
        sender_id: activeSession.user.id,
        message_type: "post",
        content: null,
        shared_post_id: postId,
      }).select("id,conversation_id,sender_id,message_type,content,shared_post_id,attachment_path,attachment_name,created_at,read_at").single();
      if (error) throw error;
      if (activeConversationId === conversationId) {
        setConversationMessages(current => [...current, data as DirectMessage]);
      }
      setSharePostTargetId(null);
      setMessage("Post shared in your conversation.");
      await loadConversations(activeSession.user.id);
      await refreshUnreadMessages(activeSession.user.id);
    } catch (error) {
      setMessage("Could not share post: " + (error instanceof Error ? error.message : String(error)));
    } finally {
      setSendingMessage(false);
    }
  }

  async function loadActivity(uid: string) {
    setActivityLoading(true);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const activeSession = sessionData.session;
    if (sessionError) throw sessionError;
      if (!activeSession || activeSession.user.id !== uid) {
        throw new Error("Your login session expired. Please sign in again.");
      }

      const { data, error } = await supabase
        .from("notifications")
        .select("id,recipient_id,actor_id,type,post_id,read_at,created_at")
        .eq("recipient_id", activeSession.user.id)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;

      const rows = (data ?? []) as ActivityNotification[];
      const actorIds = [...new Set(rows.map((item) => item.actor_id))];
      let actors: Profile[] = [];
      if (actorIds.length) {
        const result = await supabase
          .from("profiles")
          .select("id,display_name,username,bio,avatar_path,cover_image_path,profile_theme,website_url,featured_post_id, is_private")
          .in("id", actorIds);
        if (result.error) throw result.error;
        actors = await addAvatarUrls((result.data ?? []) as Profile[]);
      }
      setActivityItems(rows.map((item) => ({
        ...item,
        actor: actors.find((person) => person.id === item.actor_id),
      })));
    } catch (error) {
      const info = error as { message?: string; details?: string; hint?: string; code?: string };
      const reason = [info?.message, info?.details, info?.hint, info?.code ? "Code: " + info.code : null].filter(Boolean).join(" — ");
      setMessage("Could not refresh activity: " + (reason || "Please try again."));
    } finally {
      setActivityLoading(false);
    }
  }

  async function refreshUnreadMessages(uid: string) {
    const { data, error } = await supabase
      .from("messages")
      .select("conversation_id")
      .is("read_at", null)
      .neq("sender_id", uid);
    if (error) {
      console.error("Could not refresh unread messages:", error.message);
      return;
    }
    const counts: Record<string, number> = {};
    for (const row of data ?? []) counts[row.conversation_id] = (counts[row.conversation_id] ?? 0) + 1;
    setUnreadByConversation(counts);
  }

  async function markActivityRead(item: ActivityNotification) {
    if (item.read_at) return;
    const { error } = await supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", item.id)
      .eq("recipient_id", userId);
    if (error) {
      setMessage("Could not update activity: " + error.message);
      return;
    }
    setActivityItems((old) => old.map((entry) =>
      entry.id === item.id ? { ...entry, read_at: new Date().toISOString() } : entry
    ));
  }

  async function openActivityItem(item: ActivityNotification) {
    await markActivityRead(item);
    if (item.type === "fan" && item.actor) {
      openPublicProfile(item.actor);
      return;
    }
    setSection("Home");
    if (item.post_id) {
      setOpenCommentsPostId(item.post_id);
    } else {
      setMessage("This activity is no longer linked to a post.");
    }
  }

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
    const allowed = ["audio/mpeg", "audio/mp4", "audio/aac", "audio/ogg", "audio/wav", "audio/webm", "audio/flac"];
    if (!allowed.includes(file.type)) throw new Error("Choose an MP3, M4A, AAC, OGG, WAV, WEBM, or FLAC audio file.");
    if (file.size > 15 * 1024 * 1024) throw new Error("Songs must be 15 MB or smaller.");
    const extension = file.name.split(".").pop()?.toLowerCase() || "mp3";
    const path = `${userId}/songs/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage.from("rapter-audio").upload(path, file, { contentType: file.type });
    if (error) throw error;
    return path;
  }

  async function recordPostView(postId: string) {
    if (!userId || viewedPostIds.includes(postId)) return;
    const target = posts.find(post => post.id === postId);
    if (!target || target.user_id === userId) return;
    setViewedPostIds(old => old.includes(postId) ? old : [...old, postId]);
    const { error } = await supabase.from("post_views").upsert({ post_id: postId, viewer_id: userId }, { onConflict: "post_id,viewer_id", ignoreDuplicates: true });
    if (error) { console.error("Could not record post view:", error.message); return; }
    const { data: countRows } = await supabase.rpc("get_post_view_counts", { p_post_ids: [postId] });
    const count = (countRows ?? []).find((row: { post_id: string; view_count: number }) => row.post_id === postId)?.view_count;
    setPosts(old => old.map(post => post.id === postId ? { ...post, view_count: Number(count ?? post.view_count ?? 0) } : post));
  }

  async function createPost(communityId: string | null = null) {
    if (!postText.trim() && !postFile && !postAudioFile) {
      setMessage("Write something or choose an image first.");
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      let imagePath: string | null = null;
      let audioPath: string | null = null;
      if (postFile) imagePath = await uploadImage(postFile, "posts");
      if (postAudioFile) audioPath = await uploadAudio(postAudioFile);
      const { error } = await supabase.from("posts").insert({
        user_id: userId,
        content: postText.trim(),
        image_path: imagePath,
        music_source: audioPath ? "upload" : null,
        music_title: audioPath ? (musicTitle.trim() || postAudioFile?.name.replace(/\.[^.]+$/, "") || "Untitled song") : null,
        music_artist: audioPath ? (musicArtist.trim() || null) : null,
        music_storage_path: audioPath,
        community_id: communityId,
      });

      if (error) throw error;

      setPostText("");
      setPostFile(null);
      setPostAudioFile(null);
      setMusicTitle("");
      setMusicArtist("");
      await loadData(userId);
      setMessage("Your post has been published!");
    } catch (error) {
      console.error("Could not publish post:", error);
      const info = error as { message?: string; details?: string; hint?: string; code?: string };
      const reason = [
        info?.message,
        info?.details,
        info?.hint,
        info?.code ? `Code: ${info.code}` : null,
      ].filter(Boolean).join(" — ");
      setMessage(
        "Could not publish post: " +
        (reason || (error instanceof Error ? error.message : "Unknown error. Check the browser console for details."))
      );
    } finally {
      setSaving(false);
    }
  }

  async function createCommunity() {
    const name = communityName.trim();
    const description = communityDescription.trim();

    if (name.length < 3 || name.length > 60) {
      setMessage("Community names must be between 3 and 60 characters.");
      return;
    }
    if (description.length > 500) {
      setMessage("Descriptions must be 500 characters or fewer.");
      return;
    }

    setCommunityLoading(true);
    setMessage("");
    try {
      const slugBase = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const { data: created, error: createError } = await supabase
        .from("communities")
        .insert({
          name,
          slug: `${slugBase || "community"}-${crypto.randomUUID().slice(0, 8)}`,
          description,
          created_by: userId,
        })
        .select("*")
        .single();

      if (createError) throw createError;

      const { error: memberError } = await supabase.from("community_members").insert({
        community_id: created.id,
        user_id: userId,
        role: "owner",
      });

      if (memberError) {
        await supabase.from("communities").delete().eq("id", created.id).eq("created_by", userId);
        throw memberError;
      }

      setCommunityName("");
      setCommunityDescription("");
      await loadCommunities();
      setSelectedCommunity({ ...created, member_count: 1 } as Community);
      setMessage("Community created. Welcome to your new space!");
    } catch (error) {
      setMessage("Could not create community: " + (error instanceof Error ? error.message : "Please try again."));
    } finally {
      setCommunityLoading(false);
    }
  }

  async function joinCommunity(community: Community) {
    if (communityMemberIds.includes(community.id)) return;
    setCommunityLoading(true);
    setMessage("");
    try {
      const { error } = await supabase.from("community_members").insert({
        community_id: community.id,
        user_id: userId,
        role: "member",
      });
      if (error) throw error;
      await loadCommunities();
      setMessage(`You joined ${community.name}.`);
    } catch (error) {
      setMessage("Could not join community: " + (error instanceof Error ? error.message : "Please try again."));
    } finally {
      setCommunityLoading(false);
    }
  }

  async function leaveCommunity(community: Community) {
    if (community.created_by === userId) {
      setMessage("Community owners cannot leave their own community.");
      return;
    }
    setCommunityLoading(true);
    setMessage("");
    try {
      const { error } = await supabase
        .from("community_members")
        .delete()
        .eq("community_id", community.id)
        .eq("user_id", userId);
      if (error) throw error;
      if (selectedCommunity?.id === community.id) setSelectedCommunity(null);
      await loadCommunities();
      setMessage(`You left ${community.name}.`);
    } catch (error) {
      setMessage("Could not leave community: " + (error instanceof Error ? error.message : "Please try again."));
    } finally {
      setCommunityLoading(false);
    }
  }

  async function loadCommunityDiscussions(communityId: string) {
    setDiscussionsLoading(true);
    const { data, error } = await supabase.from("community_discussions").select("*").eq("community_id", communityId).order("is_pinned", { ascending: false }).order("created_at", { ascending: false });
    if (error) {
      setMessage("Could not load community discussions: " + error.message);
      setCommunityDiscussions([]);
      setDiscussionsLoading(false);
      return;
    }
    const rows = (data ?? []) as Omit<CommunityDiscussion, "author" | "replies">[];
    const discussionIds = rows.map(row => row.id);
    const replyResult = discussionIds.length
      ? await supabase.from("community_discussion_replies").select("*").in("discussion_id", discussionIds).order("created_at", { ascending: true })
      : { data: [], error: null };
    if (replyResult.error) setMessage("Could not load discussion replies: " + replyResult.error.message);
    const replies = (replyResult.data ?? []) as DiscussionReply[];
    const authorIds = [...new Set([...rows.map(row => row.author_id), ...replies.map(row => row.author_id)])];
    let authors: Profile[] = [];
    if (authorIds.length) {
      const people = await supabase.from("profiles").select("id,display_name,username,bio,avatar_path,cover_image_path,profile_theme,website_url,featured_post_id, is_private").in("id", authorIds);
      if (!people.error) authors = await addAvatarUrls((people.data ?? []) as Profile[]);
    }
    setCommunityDiscussions(rows.map(row => ({
      ...row,
      author: authors.find(person => person.id === row.author_id),
      replies: replies.filter(reply => reply.discussion_id === row.id).map(reply => ({
        ...reply, author: authors.find(person => person.id === reply.author_id),
      })),
    })));
    setDiscussionsLoading(false);
  }

  async function createDiscussion() {
    if (!selectedCommunity || !communityMemberIds.includes(selectedCommunity.id) && selectedCommunity.created_by !== userId) return;
    const title = discussionTitle.trim();
    const content = discussionDraft.trim();
    if (title.length < 3 || !content) {
      setMessage("Add a discussion title and message first.");
      return;
    }
    setDiscussionSubmitting(true);
    const { error } = await supabase.from("community_discussions").insert({
      community_id: selectedCommunity.id, author_id: userId, title, content,
    });
    if (error) setMessage("Could not publish discussion: " + error.message);
    else {
      setDiscussionTitle(""); setDiscussionDraft("");
      await loadCommunityDiscussions(selectedCommunity.id);
      setMessage("Discussion published!");
    }
    setDiscussionSubmitting(false);
  }

  async function replyToDiscussion(discussionId: string) {
    const content = (replyDrafts[discussionId] ?? "").trim();
    if (!content) return;
    setDiscussionSubmitting(true);
    const { error } = await supabase.from("community_discussion_replies").insert({
      discussion_id: discussionId, author_id: userId, content,
    });
    if (error) setMessage("Could not add reply: " + error.message);
    else {
      setReplyDrafts(old => ({ ...old, [discussionId]: "" }));
      if (selectedCommunity) await loadCommunityDiscussions(selectedCommunity.id);
    }
    setDiscussionSubmitting(false);
  }

  async function moderateDiscussion(discussion: CommunityDiscussion, field: "is_pinned" | "is_announcement") {
    if (!selectedCommunity) return;
    const { error } = await supabase.from("community_discussions").update({ [field]: !discussion[field] }).eq("id", discussion.id);
    if (error) setMessage("Could not update discussion: " + error.message);
    else await loadCommunityDiscussions(selectedCommunity.id);
  }

  async function deleteDiscussion(discussionId: string) {
    if (!window.confirm("Delete this discussion and its replies?")) return;
    const { error } = await supabase.from("community_discussions").delete().eq("id", discussionId);
    if (error) setMessage("Could not delete discussion: " + error.message);
    else if (selectedCommunity) await loadCommunityDiscussions(selectedCommunity.id);
  }

  useEffect(() => {
    if (selectedCommunity && (communityMemberIds.includes(selectedCommunity.id) || selectedCommunity.created_by === userId)) {
      loadCommunityDiscussions(selectedCommunity.id);
    } else {
      setCommunityDiscussions([]);
    }
  }, [selectedCommunity?.id, communityMemberIds, userId]);

  async function pinPost(postId: string) {
    if (!userId) return;
    const nextId = featuredPostId === postId ? null : postId;
    const { error } = await supabase.from("profiles").update({ featured_post_id: nextId }).eq("id", userId);
    if (error) { setMessage("Could not update pinned post: " + error.message); return; }
    setFeaturedPostId(nextId ?? "");
    setProfile(current => current ? { ...current, featured_post_id: nextId } : current);
    setPublicProfile(current => current?.id === userId ? { ...current, featured_post_id: nextId } : current);
    setMessage(nextId ? "Post pinned to your profile." : "Post unpinned.");
  }

  async function saveProfile() {
    setSaving(true);
    setMessage("");

    try {
      let avatarPath = profile?.avatar_path ?? null;
      let coverPath = profile?.cover_image_path ?? null;

      if (profileFile) avatarPath = await uploadImage(profileFile, "profile");
      if (coverFile) coverPath = await uploadImage(coverFile, "profile-covers");

      const cleanUsername = username.trim().replace(/^@/, "").toLowerCase();
      const cleanWebsite = websiteUrl.trim();
      if (cleanWebsite && !/^https?:\/\//i.test(cleanWebsite)) {
        throw new Error("Website link must start with https:// or http://.");
      }

      const { error } = await supabase
        .from("profiles")
        .update({
          display_name: displayName.trim(),
          username: cleanUsername || null,
          bio: bio.trim(),
          avatar_path: avatarPath,
          cover_image_path: coverPath,
          profile_theme: profileTheme,
          website_url: cleanWebsite || null,
          featured_post_id: featuredPostId || null,
          is_private: isPrivate,
        })
        .eq("id", userId);

      if (error) throw error;

      setProfileFile(null);
      setCoverFile(null);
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
      setCommunitySearchResults([]);
      setMessage("Enter a name or username to search.");
      return;
    }

    setSearching(true);
    setMessage("");

    try {
      // Keep people and community searches independent. A community permission
      // issue must never prevent people from appearing in the results.
      const safeTerm = term.replace(/[,%()]/g, " ").trim();
      const pattern = `%${safeTerm}%`;

      const [displayNameResult, usernameResult, communityResult] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, display_name, username, bio, avatar_path, cover_image_path, profile_theme, website_url, featured_post_id, is_private")
          .ilike("display_name", pattern)
          .limit(100),
        supabase
          .from("profiles")
          .select("id, display_name, username, bio, avatar_path, cover_image_path, profile_theme, website_url, featured_post_id, is_private")
          .ilike("username", pattern)
          .limit(100),
        supabase
          .from("communities")
          .select("id, name, slug, description, created_by, created_at")
          .ilike("name", pattern)
          .order("created_at", { ascending: false })
          .limit(100),
      ]);

      const profileRows = new Map<string, Profile>();
      for (const person of [...(displayNameResult.data ?? []), ...(usernameResult.data ?? [])]) {
        profileRows.set(person.id, person as Profile);
      }

      if (displayNameResult.error && usernameResult.error) {
        throw new Error("People search failed: " + displayNameResult.error.message);
      }

      const peopleWithAvatars = await addAvatarUrls([...profileRows.values()]);
      setSearchResults(peopleWithAvatars);

      if (communityResult.error) {
        setCommunitySearchResults([]);
        setMessage("People search worked, but community search is unavailable: " + communityResult.error.message);
      } else {
        setCommunitySearchResults(
          (communityResult.data ?? []).map((space) => ({
            ...(space as Omit<Community, "member_count">),
            member_count: communities.find((item) => item.id === space.id)?.member_count ?? 0,
          }))
        );
      }

      if (displayNameResult.error || usernameResult.error) {
        setMessage("Some people results may be missing. Try a more specific search.");
      }
    } catch (error) {
      const details = error instanceof Error ? error.message : String(error);
      setMessage("Search failed: " + details);
      setSearchResults([]);
      setCommunitySearchResults([]);
    } finally {
      setSearching(false);
    }
  }

  async function deletePost(postId: string) {
    if (!window.confirm("Delete this post permanently?")) return;

    setMessage("");
    try {
      // Resolve the authenticated account at the moment of the action.
      // Do not trust cached feed state: it may belong to the previous account
      // briefly after an account switch.
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const activeUserId = authData.user?.id;
      if (!activeUserId) {
        throw new Error("Your login session is missing. Please sign in again.");
      }

      // Verify ownership against the database under the current user's RLS context.
      const { data: targetPost, error: lookupError } = await supabase
        .from("posts")
        .select("id, user_id")
        .eq("id", postId)
        .maybeSingle();

      if (lookupError) throw lookupError;
      if (!targetPost) {
        throw new Error("This post is no longer available to this account. Refresh the feed and try again.");
      }
      if (targetPost.user_id !== activeUserId) {
        throw new Error("Only the account that created this post can delete it.");
      }

      const { data: deletedRows, error } = await supabase
        .from("posts")
        .delete()
        .eq("id", postId)
        .eq("user_id", activeUserId)
        .select("id");

      if (error) throw error;
      if (!deletedRows || deletedRows.length === 0) {
        throw new Error("The post was not deleted. Your account may have changed; refresh and try again.");
      }

      setPosts((current) => current.filter((post) => post.id !== postId));
      setMessage("Post deleted.");
    } catch (error) {
      const info = error as { message?: string; code?: string; details?: string; hint?: string };
      const detail = [info.message, info.code ? `Code: ${info.code}` : null, info.details, info.hint]
        .filter(Boolean).join(" — ");
      setMessage("Could not delete post: " + (detail || "Please refresh and try again."));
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

  async function openFanList(personId: string, kind: "fans" | "fanOf") {
    setFanList([]);
    setFanListTitle(kind === "fans" ? "Fans" : "Fan of");
    setFanListLoading(true);
    setMessage("");

    try {
      const column = kind === "fans" ? "creator_id" : "fan_id";
      const { data: relationships, error: relationshipError } = await supabase
        .from("fans")
        .select("fan_id, creator_id")
        .eq(column, personId);

      if (relationshipError) throw relationshipError;

      const ids = [...new Set((relationships ?? []).map((row) => kind === "fans" ? row.fan_id : row.creator_id))];
      if (ids.length === 0) {
        setFanList([]);
        return;
      }

      const { data: people, error: peopleError } = await supabase
        .from("profiles")
        .select("id, display_name, username, bio, avatar_path, cover_image_path, profile_theme, website_url, featured_post_id, is_private")
        .in("id", ids);

      if (peopleError) throw peopleError;
      const withAvatars = await addAvatarUrls((people ?? []) as Profile[]);
      setFanList(withAvatars);
    } catch (error) {
      setMessage("Could not load this list: " + (error instanceof Error ? error.message : "Please try again."));
    } finally {
      setFanListLoading(false);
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
      } else if (publicProfile?.id === creatorId && publicProfile.is_private) {
        if (outgoingFanRequestIds.includes(creatorId)) {
          const { error } = await supabase.from("fan_requests").delete().eq("requester_id", userId).eq("creator_id", creatorId);
          if (error) throw error;
          setOutgoingFanRequestIds(ids => ids.filter(id => id !== creatorId));
          setMessage("Fan request cancelled.");
        } else {
          const { error } = await supabase.from("fan_requests").insert({ requester_id: userId, creator_id: creatorId });
          if (error) throw error;
          setOutgoingFanRequestIds(ids => [...ids, creatorId]);
          setMessage("Fan request sent.");
        }
      } else {
        const { error } = await supabase.from("fans").insert({
          fan_id: userId,
          creator_id: creatorId,
        });
        if (error) throw error;
      }

      await loadData(userId);
      if (!(publicProfile?.id === creatorId && publicProfile.is_private && !alreadyFan)) setMessage(alreadyFan ? "You are no longer a fan." : "You are now a fan!");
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

  async function loadFanRequests(uid: string) {
    const [{ data: incoming, error: incomingError }, { data: outgoing, error: outgoingError }] = await Promise.all([
      supabase.from("fan_requests").select("id,requester_id,creator_id,created_at").eq("creator_id", uid).order("created_at", { ascending: false }),
      supabase.from("fan_requests").select("id,requester_id,creator_id,created_at").eq("requester_id", uid),
    ]);
    if (incomingError || outgoingError) { setMessage("Could not load fan requests: " + (incomingError?.message || outgoingError?.message)); return; }
    const rows = (incoming ?? []) as FanRequest[];
    const requesterIds = [...new Set(rows.map(row => row.requester_id))];
    let people: Profile[] = [];
    if (requesterIds.length) {
      const { data } = await supabase.from("profiles").select("id,display_name,username,bio,avatar_path,cover_image_path,profile_theme,website_url,featured_post_id,is_private").in("id", requesterIds);
      people = await addAvatarUrls((data ?? []) as Profile[]);
    }
    setIncomingFanRequests(rows.map(row => ({ ...row, requester: people.find(person => person.id === row.requester_id) })));
    setOutgoingFanRequestIds((outgoing ?? []).map(row => row.creator_id));
  }

  async function respondToFanRequest(request: FanRequest, approve: boolean) {
    setSaving(true);
    const { error: deleteError } = await supabase.from("fan_requests").delete().eq("id", request.id);
    if (deleteError) { setMessage("Could not update request: " + deleteError.message); setSaving(false); return; }
    if (approve) {
      const { error } = await supabase.from("fans").upsert({ fan_id: request.requester_id, creator_id: userId }, { onConflict: "fan_id,creator_id", ignoreDuplicates: true });
      if (error) { setMessage("Request removed, but approval failed: " + error.message); setSaving(false); await loadFanRequests(userId); return; }
    }
    await loadFanRequests(userId);
    await loadData(userId);
    setSaving(false);
    setMessage(approve ? "Fan request approved." : "Fan request declined.");
  }

  async function setAccountPrivacy(nextPrivate: boolean) {
    setSaving(true);
    const { error } = await supabase.from("profiles").update({ is_private: nextPrivate }).eq("id", userId);
    if (error) setMessage("Could not update account privacy: " + error.message);
    else {
      setIsPrivate(nextPrivate);
      setProfile(current => current ? { ...current, is_private: nextPrivate } : current);
      setMessage(nextPrivate ? "Your account is now private. Only approved Fans can see your posts." : "Your account is now public.");
    }
    setSaving(false);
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
      // Verify the active Supabase session immediately before writing.
      // This prevents a stale UI userId from being used with an anonymous request.
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const activeSession = sessionData.session;

      if (sessionError) throw sessionError;

      if (!activeSession?.user) {
        router.replace("/login");
        throw new Error("Your login session has expired. Please sign in again.");
      }

      const { error } = await supabase.from("comments").insert({
        post_id: postId,
        user_id: activeSession.user.id,
        content,
      });

      if (error) throw error;

      setCommentDrafts((current) => ({ ...current, [postId]: "" }));
      await loadData(userId);
    } catch (error) {
      console.error("Could not add comment:", error);
      const info = error as { message?: string; details?: string; hint?: string; code?: string };
      const details = [
        info?.message,
        info?.details,
        info?.hint,
        info?.code ? `Code: ${info.code}` : null,
      ].filter(Boolean).join(" — ");
      setMessage("Could not add comment: " + (details || "Unknown error. Check the browser console."));
    } finally {
      setCommenting((current) => current.filter((id) => id !== postId));
    }
  }

  async function removeComment(commentId: string, postId: string) {
    if (deletingComment.includes(commentId)) return;

    setDeletingComment((current) => [...current, commentId]);
    setMessage("");

    try {
      // Confirm the signed-in session before attempting an owner-only delete.
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const activeSession = sessionData.session;

      if (sessionError) throw sessionError;

      if (!activeSession?.user) {
        router.replace("/login");
        throw new Error("Your login session has expired. Please sign in again.");
      }

      const { error } = await supabase
        .from("comments")
        .delete()
        .eq("id", commentId)
        .eq("user_id", activeSession.user.id);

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
      console.error("Could not delete comment:", error);
      const info = error as { message?: string; details?: string; hint?: string; code?: string };
      const details = [info?.message, info?.details, info?.hint, info?.code ? `Code: ${info.code}` : null]
        .filter(Boolean).join(" — ");
      setMessage("Could not delete comment: " + (details || "Please try again."));
    } finally {
      setDeletingComment((current) =>
        current.filter((id) => id !== commentId)
      );
    }
  }


  async function loadParallelLives() {
    const [{ data: stories, error: storyError }, { data: branches, error: branchError }] = await Promise.all([
      supabase.from("rapter_parallel_lives").select("id,creator_id,title,premise,created_at").order("created_at", { ascending: false }),
      supabase.from("rapter_parallel_branches").select("id,story_id,parent_branch_id,author_id,content,created_at").order("created_at", { ascending: true }),
    ]);
    if (storyError || branchError) { setMessage("Could not load Parallel Lives: " + (storyError?.message || branchError?.message)); return; }
    setParallelLives((stories ?? []) as typeof parallelLives);
    setParallelBranches((branches ?? []) as typeof parallelBranches);
  }

  async function createParallelLife() {
    const title = parallelTitle.trim(); const premise = parallelPremise.trim();
    if (!title || !premise) { setMessage("Add a title and a starting scenario."); return; }
    setParallelSaving(true);
    const { error } = await supabase.from("rapter_parallel_lives").insert({ creator_id: userId, title, premise });
    if (error) setMessage("Could not create Parallel Life: " + error.message);
    else { setParallelTitle(""); setParallelPremise(""); setMessage("Your Parallel Life is live. Others can add alternate paths."); await loadParallelLives(); }
    setParallelSaving(false);
  }

  async function addParallelBranch(storyId: string) {
    const content = (parallelDrafts[storyId] ?? "").trim();
    if (!content) { setMessage("Write a continuation before adding a branch."); return; }
    setParallelSaving(true);
    const { error } = await supabase.from("rapter_parallel_branches").insert({
      story_id: storyId, parent_branch_id: parallelParents[storyId] || null, author_id: userId, content,
    });
    if (error) setMessage("Could not add story branch: " + error.message);
    else { setParallelDrafts(old => ({ ...old, [storyId]: "" })); setMessage("Your alternate path has been added."); await loadParallelLives(); }
    setParallelSaving(false);
  }

  async function getMuseumSession() {
    const { data, error } = await supabase.auth.getSession();
    const activeSession = data.session;
    if (error || !activeSession || activeSession.user.id !== userId) {
      setMessage("Your login session is not available. Please sign in again, then reopen Digital Museums.");
      if (!activeSession) router.replace("/login");
      return null;
    }
    return activeSession;
  }

  function getMuseumDbClient(accessToken: string) {
    return createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        global: { headers: { Authorization: `Bearer ${accessToken}` } },
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      }
    );
  }

  async function loadMuseums() {
    const activeSession = await getMuseumSession();
    if (!activeSession) return;
    const museumDb = getMuseumDbClient(activeSession.access_token);

    const [{ data: rows, error: museumError }, { data: items, error: itemError }] = await Promise.all([
      museumDb.from("rapter_digital_museums").select("id,owner_id,title,description,created_at,is_private").order("created_at", { ascending: false }),
      museumDb.from("rapter_museum_items").select("id,museum_id,owner_id,title,description,image_url,content_type,media_url,post_id,created_at").order("created_at", { ascending: false }),
    ]);
    if (museumError || itemError) { setMessage("Could not load Digital Museums: " + (museumError?.message || itemError?.message)); return; }
    setMuseums((rows ?? []) as typeof museums);
    const enrichedItems = await Promise.all((items ?? []).map(async (item: typeof museumItems[number]) => {
      const storedValue = item.media_url || item.image_url || "";
      if (!storedValue || storedValue.startsWith("https://") || storedValue.startsWith("http://") || item.content_type === "post") return { ...item, media_display_url: storedValue };
      const bucket = item.content_type === "music" ? "rapter-audio" : BUCKET;
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(storedValue, 3600);
      if (error) console.error("Could not create museum exhibit URL:", error.message);
      return { ...item, media_display_url: data?.signedUrl || "" };
    }));
    setMuseumItems(enrichedItems as typeof museumItems);
  }

  async function createMuseum() {
    const title = museumTitle.trim();
    if (!title) { setMessage("Give your museum a title."); return; }
    const activeSession = await getMuseumSession();
    if (!activeSession) return;
    setMuseumSaving(true);
    const museumDb = getMuseumDbClient(activeSession.access_token);
    const { error } = await museumDb.from("rapter_digital_museums").insert({ owner_id: activeSession.user.id, title, description: museumDescription.trim(), is_private: true });
    if (error) setMessage("Could not create museum: " + error.message);
    else { setMuseumTitle(""); setMuseumDescription(""); setMessage("Your Digital Museum has been created."); await loadMuseums(); }
    setMuseumSaving(false);
  }

  async function toggleMuseumPrivacy(museum: typeof museums[number]) {
    const activeSession = await getMuseumSession();
    if (!activeSession || museum.owner_id !== activeSession.user.id) return;
    const nextPrivate = !museum.is_private;
    const museumDb = getMuseumDbClient(activeSession.access_token);
    const { error } = await museumDb
      .from("rapter_digital_museums")
      .update({ is_private: nextPrivate })
      .eq("id", museum.id)
      .eq("owner_id", activeSession.user.id);
    if (error) {
      setMessage("Could not update museum privacy: " + error.message);
      return;
    }
    setMuseums(current => current.map(item => item.id === museum.id ? { ...item, is_private: nextPrivate } : item));
    setMessage(nextPrivate ? "Your museum is now private." : "Your museum is now public to signed-in RAPTER users.");
    await loadMuseums();
  }

  async function addMuseumItem(museumId: string) {
    const activeSession = await getMuseumSession();
    if (!activeSession) return;
    const draft = museumItemDrafts[museumId] ?? { title: "", description: "", content_type: "image" as const, media_url: "", post_id: "" };
    const selectedFile = museumFiles[museumId] || null;
    const existingCount = museumItems.filter(item => item.museum_id === museumId).length;
    if (existingCount >= 16) { setMessage("This museum already has all 16 exhibit spaces filled."); return; }
    if (!draft.title.trim()) { setMessage("Add an exhibit title."); return; }
    if (draft.content_type === "post" && !draft.post_id) { setMessage("Choose a RAPTER post for this exhibit."); return; }
    if (draft.content_type !== "post" && !selectedFile && !draft.media_url.trim().toLowerCase().startsWith("https://")) { setMessage("Choose a file to upload or add a valid HTTPS media URL."); return; }
    if (selectedFile) {
      const validType = draft.content_type === "image" ? selectedFile.type.startsWith("image/") : selectedFile.type.startsWith("audio/");
      if (!validType) { setMessage(draft.content_type === "image" ? "Choose an image file." : "Choose an audio file."); return; }
      const maxBytes = draft.content_type === "image" ? 8 * 1024 * 1024 : 15 * 1024 * 1024;
      if (selectedFile.size > maxBytes) { setMessage(draft.content_type === "image" ? "Images must be 8 MB or smaller." : "Audio files must be 15 MB or smaller."); return; }
    }
    setMuseumSaving(true);
    let storedPath = "";
    const bucket = draft.content_type === "music" ? "rapter-audio" : BUCKET;
    if (selectedFile) {
      const extension = selectedFile.name.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8) || (draft.content_type === "music" ? "audio" : "image");
      storedPath = `${activeSession.user.id}/museum/${museumId}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from(bucket).upload(storedPath, selectedFile, { cacheControl: "3600", contentType: selectedFile.type, upsert: false });
      if (uploadError) { setMessage("Could not upload exhibit file: " + uploadError.message); setMuseumSaving(false); return; }
    }
    const mediaValue = selectedFile ? storedPath : getMuseumMediaUrl(draft.media_url);
    const museumDb = getMuseumDbClient(activeSession.access_token);
    const { error } = await museumDb.from("rapter_museum_items").insert({
      museum_id: museumId, owner_id: activeSession.user.id, title: draft.title.trim(),
      description: draft.description.trim(), content_type: draft.content_type,
      media_url: draft.content_type === "post" ? null : mediaValue,
      post_id: draft.content_type === "post" ? draft.post_id : null,
      image_url: draft.content_type === "image" ? mediaValue : null,
    });
    if (error) {
      if (storedPath) await supabase.storage.from(bucket).remove([storedPath]);
      setMessage("Could not add exhibit: " + error.message);
    } else {
      setMuseumItemDrafts(old => ({ ...old, [museumId]: { title: "", description: "", content_type: "image", media_url: "", post_id: "" } }));
      setMuseumFiles(old => ({ ...old, [museumId]: null }));
      setMessage("Exhibit added to your museum.");
      await loadMuseums();
    }
    setMuseumSaving(false);
  }

  async function removeMuseumExhibit(item: typeof museumItems[number]) {
    const activeSession = await getMuseumSession();
    if (!activeSession || item.owner_id !== activeSession.user.id) return;
    const confirmed = window.confirm(`Remove "${item.title}" from this museum? This cannot be undone.`);
    if (!confirmed) return;
    const museumDb = getMuseumDbClient(activeSession.access_token);
    const { error } = await museumDb.from("rapter_museum_items").delete().eq("id", item.id).eq("owner_id", activeSession.user.id);
    if (error) { setMessage("Could not remove exhibit: " + error.message); return; }
    const storedPath = item.media_url || item.image_url || "";
    if (storedPath && !storedPath.startsWith("http://") && !storedPath.startsWith("https://")) {
      const bucket = item.content_type === "music" ? "rapter-audio" : BUCKET;
      const { error: storageError } = await supabase.storage.from(bucket).remove([storedPath]);
      if (storageError) console.warn("Exhibit removed from museum, but stored media cleanup failed:", storageError.message);
    }
    setMuseumItems(old => old.filter(existing => existing.id !== item.id));
    setExpandedMuseumExhibit(current => current?.museumId === item.museum_id ? null : current);
    setMessage("Exhibit removed from your museum.");
  }

  async function sharePostToMuseum(postId: string, museumId: string) {
    const activeSession = await getMuseumSession();
    if (!activeSession) return;
    const targetMuseum = museums.find(museum => museum.id === museumId && museum.owner_id === activeSession.user.id);
    if (!targetMuseum) { setMessage("Choose one of your own museums."); return; }
    if (museumItems.filter(item => item.museum_id === museumId).length >= 16) { setMessage("That museum already has all 16 exhibit spaces filled."); return; }
    const sourcePost = posts.find(post => post.id === postId);
    if (!sourcePost) { setMessage("This post is no longer available."); return; }
    setSharingToMuseum(true);
    const museumDb = getMuseumDbClient(activeSession.access_token);
    const { error } = await museumDb.from("rapter_museum_items").insert({
      museum_id: museumId, owner_id: activeSession.user.id,
      title: (sourcePost.content || sourcePost.music_title || "Shared RAPTER post").slice(0, 100),
      description: "Shared from a RAPTER post.", content_type: "post", post_id: postId,
      media_url: null, image_url: null,
    });
    if (error) setMessage("Could not share post to museum: " + error.message);
    else { setMessage("Post added to your museum."); setSharePostTargetId(null); setShowMuseumShareOptions(false); await loadMuseums(); }
    setSharingToMuseum(false);
  }

  async function loadCapsules() {
    const { data, error } = await supabase.from("rapter_time_capsules").select("id,owner_id,title,message,unlock_at,community_id,created_at").order("unlock_at", { ascending: true });
    if (error) { setMessage("Could not load Time Capsules: " + error.message); return; }
    setCapsules((data ?? []) as typeof capsules);
  }

  async function createCapsule() {
    const title = capsuleTitle.trim();
    const body = capsuleMessage.trim();
    const unlockAt = new Date(capsuleUnlockAt);
    if (!title || !body || !capsuleUnlockAt || Number.isNaN(unlockAt.getTime()) || unlockAt.getTime() <= Date.now()) {
      setMessage("Add a title, a message, and a future unlock date.");
      return;
    }
    setCapsuleSaving(true);
    setMessage("");
    const { error } = await supabase.from("rapter_time_capsules").insert({
      owner_id: userId, title, message: body, unlock_at: unlockAt.toISOString(),
      community_id: capsuleCommunityId || null,
    });
    if (error) setMessage("Could not create Time Capsule: " + error.message);
    else {
      setCapsuleTitle(""); setCapsuleMessage(""); setCapsuleUnlockAt(""); setCapsuleCommunityId("");
      setMessage("Your Time Capsule has been sealed.");
      await loadCapsules();
    }
    setCapsuleSaving(false);
  }

  async function loadMysteryData() {
    setMysteryLoading(true);
    const [profileResult, requestResult] = await Promise.all([
      supabase.from("rapter_mystery_profiles").select("interests,enabled").eq("user_id", userId).maybeSingle(),
      supabase.rpc("rapter_mystery_requests"),
    ]);
    if (profileResult.error) setMessage("Could not load Mystery Connections settings: " + profileResult.error.message);
    else {
      setMysteryEnabled(Boolean(profileResult.data?.enabled));
      setMysteryInterestsText((profileResult.data?.interests ?? []).join(", "));
    }
    if (requestResult.error) setMessage("Could not load Mystery Connections: " + requestResult.error.message);
    else setMysteryRequests((requestResult.data ?? []) as typeof mysteryRequests);
    setMysteryLoading(false);
  }

  async function saveMysteryProfile(nextEnabled = mysteryEnabled) {
    const interests = [...new Set(mysteryInterestsText.split(",").map(value => value.trim().toLowerCase()).filter(Boolean))].slice(0, 8);
    if (nextEnabled && interests.length === 0) {
      setMessage("Add at least one interest before enabling Mystery Connections.");
      return;
    }
    setMysteryBusyId("profile");
    const { error } = await supabase.from("rapter_mystery_profiles").upsert({
      user_id: userId, interests, enabled: nextEnabled, updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    if (error) setMessage("Could not save Mystery Connections: " + error.message);
    else {
      setMysteryEnabled(nextEnabled);
      setMysteryInterestsText(interests.join(", "));
      setMessage(nextEnabled ? "Mystery Connections is enabled. You can now discover people with shared interests." : "Mystery Connections is paused.");
      await findMysteryMatches();
      await loadMysteryData();
    }
    setMysteryBusyId("");
  }

  async function findMysteryMatches() {
    const { data, error } = await supabase.rpc("rapter_mystery_matches");
    if (error) { setMessage("Could not find Mystery Connections: " + error.message); return; }
    setMysteryMatches((data ?? []) as typeof mysteryMatches);
  }

  async function requestMysteryConnection(matchToken: string) {
    setMysteryBusyId(matchToken);
    const { error } = await supabase.rpc("rapter_mystery_request", { p_match_token: matchToken });
    if (error) setMessage("Could not send mystery request: " + error.message);
    else {
      setMessage("Your anonymous connection request was sent.");
      await findMysteryMatches();
      await loadMysteryData();
    }
    setMysteryBusyId("");
  }

  async function respondMysteryConnection(requestId: string, accept: boolean) {
    setMysteryBusyId(requestId);
    const { error } = await supabase.rpc("rapter_mystery_respond", { p_request_id: requestId, p_accept: accept });
    if (error) setMessage("Could not update mystery request: " + error.message);
    else {
      setMessage(accept ? "Connection accepted. You can now see each other's profiles." : "Request declined.");
      await loadMysteryData();
    }
    setMysteryBusyId("");
  }

  async function openRevealedMysteryProfile(personId: string) {
    const { data, error } = await supabase.from("profiles").select("id,display_name,username,bio,avatar_path,cover_image_path,profile_theme,website_url,featured_post_id,is_private").eq("id", personId).single();
    if (error || !data) { setMessage("Could not open the connected profile: " + (error?.message ?? "Profile unavailable.")); return; }
    const [person] = await addAvatarUrls([data as Profile]);
    openPublicProfile(person);
  }

  useEffect(() => {
    if (!userId) return;
    if (section === "Parallel Lives") void loadParallelLives();
    if (section === "Digital Museums") void loadMuseums();
    if (section === "Time Capsule") void loadCapsules();
    if (section === "Mystery Connections") void loadMysteryData();
  }, [section, userId]);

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

  const trendingPosts = [...posts].sort((a, b) => {
    const score = (post: Post) => (post.like_count ?? 0) * 3 + (post.comments ?? []).length * 4 + (post.view_count ?? 0) * 0.15;
    return score(b) - score(a);
  }).slice(0, 20);

  const visiblePosts =
    section === "History"
      ? posts.filter((post) => post.user_id === userId)
      : section === "Communities" && selectedCommunity
        ? posts.filter((post) => post.community_id === selectedCommunity.id)
        : section === "Home" && !showAllFeedPosts
          ? discoverPosts
          : posts;

  return (
    <main className="min-h-screen bg-[#080d19] text-white">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#080d19]/95 px-4 py-4 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button type="button" aria-label="Open navigation menu" aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen(true)} className="hidden max-[639px]:inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 text-xl text-white hover:bg-white/10">☰</button>
            <button onClick={() => { setMessage(""); setSection("Home"); setMobileMenuOpen(false); }} className="text-2xl font-black tracking-[0.2em] text-blue-400">RAPTER</button>
          </div>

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
              <span className="max-[639px]:hidden">My Profile</span>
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

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[70] hidden max-[639px]:block">
          <button type="button" aria-label="Close navigation menu" onClick={() => setMobileMenuOpen(false)} className="absolute inset-0 h-full w-full bg-black/70" />
          <aside className="absolute inset-y-0 left-0 flex w-[min(84vw,340px)] flex-col overflow-y-auto border-r border-white/10 bg-[#0d1222] px-4 pb-8 pt-5 shadow-2xl">
            <div className="mb-6 flex items-center justify-between"><span className="text-xl font-black tracking-[0.16em] text-blue-400">RAPTER</span><button type="button" aria-label="Close menu" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-2 text-2xl text-gray-300 hover:bg-white/10">×</button></div>
            <div className="mb-5 flex items-center gap-3 border-b border-white/10 pb-5">
              {profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="h-12 w-12 rounded-full object-cover" /> : <span className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-600/20 text-lg font-bold text-blue-300">{(displayName || email).charAt(0).toUpperCase()}</span>}
              <div className="min-w-0"><p className="truncate font-semibold">{displayName || "RAPTER member"}</p><p className="truncate text-xs text-gray-400">{username ? "@" + username : email}</p></div>
            </div>
            <nav className="flex flex-col gap-1">
              {["Home","Create Post","Search Users","Trending Posts","Profile","History","Communities","Messages","Activity","Parallel Lives","Digital Museums","Time Capsule","Mystery Connections","Settings"].map((item) => (
                <button key={item} type="button" onClick={() => { setMessage(""); setSection(item); setMobileMenuOpen(false); }} className={"w-full rounded-xl px-4 py-3 text-left text-sm font-medium " + (section === item ? "bg-blue-600/20 text-blue-300" : "text-gray-300 hover:bg-white/5")}>
                  <span className="mr-3 inline-block w-5 text-center text-base">{item === "Home" ? "⌂" : item === "Create Post" ? "＋" : item === "Search Users" ? "⌕" : item === "Trending Posts" ? "↗" : item === "Profile" ? "◉" : item === "History" ? "↺" : item === "Communities" ? "◇" : item === "Messages" ? "✉" : item === "Activity" ? "♧" : item === "Parallel Lives" ? "⑂" : item === "Digital Museums" ? "▧" : item === "Time Capsule" ? "⌛" : item === "Mystery Connections" ? "✧" : "⚙"}</span>{item}
                </button>
              ))}
            </nav>
            <button type="button" onClick={() => { setMobileMenuOpen(false); void handleLogout(); }} className="mt-6 rounded-xl border border-white/10 px-4 py-3 text-left text-sm text-gray-300 hover:bg-white/5">↪ Log out</button>
          </aside>
        </div>
      )}

      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 pb-24 max-[639px]:px-3 max-[639px]:pt-4 xl:grid-cols-[210px_minmax(0,1fr)_250px]">
        <aside className="max-[639px]:hidden">
          <nav className="flex gap-2 overflow-x-auto pb-2 xl:sticky xl:top-24 xl:block xl:space-y-2">
            {[
              "Home",
              "Create Post",
              "Search Users",
              "Trending Posts",
              "Profile",
              "History",
              "Communities",
              "Messages",
              "Activity",
              "Parallel Lives",
              "Digital Museums",
              "Time Capsule",
              "Mystery Connections",
              "Settings",
            ].map((item) => (
              <button
                key={item}
                onClick={() => { setMessage(""); setSection(item); }}
                className={`shrink-0 rounded-xl px-4 py-3 text-left text-sm font-medium xl:w-full ${
                  section === item
                    ? "bg-blue-600/20 text-blue-400"
                    : "text-gray-400 hover:bg-white/5 hover:text-white"
                }`}
              >
                {item === "Home" && "⌂ "}
                {item === "Create Post" && "＋ "}
                {item === "Search Users" && "⌕ "}
                {item === "Trending Posts" && "↗ "}
                {item === "Profile" && "◉ "}
                {item === "History" && "↺ "}
                {item === "Communities" && "◇ "}
                {item === "Messages" && "✉ "}
                {item === "Activity" && "◉ "}
                {item === "Parallel Lives" && "⑂ "}
                {item === "Digital Museums" && "▧ "}
                {item === "Time Capsule" && "⌛ "}
                {item === "Mystery Connections" && "✧ "}
                {item === "Settings" && "⚙ "}
                {item}{item === "Activity" && activityItems.some((entry) => !entry.read_at) ? ` · ${activityItems.filter((entry) => !entry.read_at).length}` : ""}{item === "Messages" && Object.values(unreadByConversation).reduce((sum, count) => sum + count, 0) > 0 ? ` · ${Object.values(unreadByConversation).reduce((sum, count) => sum + count, 0)}` : ""}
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

              <div className="mb-6 overflow-hidden rounded-2xl border border-white/10">
                {profile?.cover_url ? <img src={profile.cover_url} alt="Profile cover" className="h-36 w-full object-cover" /> : <div className="h-36 w-full bg-gradient-to-r from-blue-950 via-indigo-900 to-slate-900" />}
                <div className="p-4">
                  <p className="font-semibold">Cover image</p>
                  <input type="file" accept="image/*" onChange={e => setCoverFile(e.target.files?.[0] ?? null)} className="mt-2 block max-w-full text-xs text-gray-400" />
                  {coverFile && <p className="mt-1 text-xs text-blue-300">Selected: {coverFile.name}</p>}
                </div>
              </div>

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

              <label className="mb-2 block text-sm text-gray-400">Profile theme</label>
              <select value={profileTheme} onChange={e => setProfileTheme(e.target.value)} className="mb-4 w-full rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm">
                <option value="midnight">Midnight blue</option><option value="ocean">Ocean teal</option><option value="sunset">Sunset violet</option>
              </select>
              <label className="mb-2 block text-sm text-gray-400">Website or social link</label>
              <input value={websiteUrl} onChange={e => setWebsiteUrl(e.target.value)} maxLength={300} placeholder="https://your-site.com" className="mb-4 w-full rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm outline-none focus:border-blue-500" />
              <label className="mb-2 block text-sm text-gray-400">Featured post</label>
              <select value={featuredPostId} onChange={e => setFeaturedPostId(e.target.value)} className="mb-5 w-full rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm">
                <option value="">No featured post</option>
                {posts.filter(post => post.user_id === userId).map(post => <option key={post.id} value={post.id}>{(post.content || "Image post").slice(0, 70)}</option>)}
              </select>

              <div className="mb-5 flex flex-wrap gap-5 border-y border-white/10 py-4 text-sm text-gray-400">
                <button
                  type="button"
                  onClick={() => openFanList(userId, "fans")}
                  className="text-left transition hover:text-blue-300"
                >
                  <strong className="text-white">{fanStats[userId]?.fans ?? 0}</strong>{" "}
                  Fans
                </button>
                <button
                  type="button"
                  onClick={() => openFanList(userId, "fanOf")}
                  className="text-left transition hover:text-blue-300"
                >
                  <strong className="text-white">{fanStats[userId]?.fanOf ?? 0}</strong>{" "}
                  Fan of
                </button>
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
              <div className={`overflow-hidden rounded-2xl border border-white/10 p-0 ${publicProfile.profile_theme === "ocean" ? "bg-[#0d2528]" : publicProfile.profile_theme === "sunset" ? "bg-[#24172d]" : "bg-[#111a2b]"}`}>
                {publicProfile.cover_url ? <img src={publicProfile.cover_url} alt="Profile cover" className="h-44 w-full object-cover" /> : <div className={`h-44 w-full ${publicProfile.profile_theme === "ocean" ? "bg-gradient-to-r from-teal-950 to-cyan-900" : publicProfile.profile_theme === "sunset" ? "bg-gradient-to-r from-fuchsia-950 to-orange-900" : "bg-gradient-to-r from-blue-950 to-slate-900"}`} />}
                <div className="p-6">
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
                  <p className="mt-5 whitespace-pre-wrap text-sm leading-6 text-gray-300">{publicProfile.bio}</p>
                )}
                {publicProfile.website_url && <a href={publicProfile.website_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm text-blue-300 underline">{publicProfile.website_url}</a>}
                <div className="mt-5 flex flex-wrap gap-6 border-t border-white/10 pt-4 text-sm text-gray-400">
                  <span>
                    <strong className="text-white">
                      {posts.filter((post) => post.user_id === publicProfile.id).length}
                    </strong>{" "}
                    Posts
                  </span>
                  <button
                    type="button"
                    onClick={() => openFanList(publicProfile.id, "fans")}
                    className="text-left transition hover:text-blue-300"
                  >
                    <strong className="text-white">{fanStats[publicProfile.id]?.fans ?? 0}</strong>{" "}
                    Fans
                  </button>
                  <button
                    type="button"
                    onClick={() => openFanList(publicProfile.id, "fanOf")}
                    className="text-left transition hover:text-blue-300"
                  >
                    <strong className="text-white">{fanStats[publicProfile.id]?.fanOf ?? 0}</strong>{" "}
                    Fan of
                  </button>
                </div>

                {publicProfile.id !== userId && (
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button onClick={() => startConversation(publicProfile)} className="rounded-xl border border-blue-500/40 bg-blue-500/10 px-5 py-3 text-sm font-semibold text-blue-300 hover:bg-blue-500/20">✉ Message</button>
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
                        : publicProfile.is_private
                          ? outgoingFanRequestIds.includes(publicProfile.id) ? "Request sent · Cancel" : "Request to become a Fan"
                          : "＋ Become a Fan"}
                  </button>
                  </div>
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
              </div>

              {publicProfile.featured_post_id && posts.find(post => post.id === publicProfile.featured_post_id) && (
                <div className="mt-5 rounded-2xl border border-blue-500/30 bg-blue-500/5 p-5">
                  <p className="mb-3 text-xs font-bold uppercase tracking-widest text-blue-300">Featured post</p>
                  {(() => { const featured = posts.find(post => post.id === publicProfile.featured_post_id)!; return <><p className="whitespace-pre-wrap text-sm text-gray-200">{featured.content}</p>{featured.image_url && <img src={featured.image_url} alt="Featured post" className="mt-3 max-h-80 w-full rounded-xl object-contain" />}</>; })()}
                </div>
              )}

              <h3 className="mb-4 mt-7 text-xl font-bold">Posts</h3>
              <div className="space-y-4">
                {posts.filter((post) => post.user_id === publicProfile.id).map((post) => (
                  <article key={post.id} onMouseEnter={() => recordPostView(post.id)} onTouchStart={() => recordPostView(post.id)} className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">
                    {post.content && (
                      <p className="whitespace-pre-wrap text-sm leading-7 text-gray-200">{post.content}</p>
                    )}
                    {post.image_url && <img src={post.image_url} alt="Post" className="mt-4 max-h-[500px] w-full rounded-xl object-contain" />}
                    {post.audio_url && <div className="mt-4 rounded-xl border border-blue-500/20 bg-blue-500/5 p-4"><p className="mb-2 text-sm font-semibold text-white">♫ {post.music_title || "Song"}{post.music_artist ? ` · ${post.music_artist}` : ""}</p><audio controls preload="none" src={post.audio_url} className="w-full" onPlay={() => recordPostView(post.id)} /></div>}
                    <div className="mt-4 flex items-center gap-5 border-t border-white/10 pt-3 text-sm text-gray-400">
                      {publicProfile.id === userId && <button type="button" onClick={() => pinPost(post.id)} title={featuredPostId === post.id ? "Unpin from profile" : "Pin to profile"} aria-label={featuredPostId === post.id ? "Unpin post" : "Pin post"} className={`rounded-lg p-2 ${featuredPostId === post.id ? "bg-blue-500/20 text-blue-300" : "text-gray-400 hover:bg-white/10 hover:text-white"}`}>📌</button>}
                      <button type="button" onClick={() => { recordPostView(post.id); setSelectedPostId(post.id); }} title="Open large view" aria-label="Open post in large view" className="rounded-lg p-2 text-gray-400 hover:bg-white/10 hover:text-white">⤢</button>
                      <span>♥ {post.like_count ?? 0} likes</span>
                      {post.user_id === userId && <span>◉ {post.view_count ?? 0} views</span>}
                      <button type="button" onClick={() => setSharePostTargetId(post.id)} className="rounded-lg px-2 py-1 hover:bg-white/10 hover:text-blue-300">↗ Share</button>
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


          {section === "Settings" && (
            <div className="space-y-6">
              <section className="rounded-2xl border border-white/10 bg-[#111a2b] p-6">
                <h2 className="text-2xl font-bold">Account settings</h2>
                <p className="mt-2 text-sm text-gray-400">Choose who can see your posts and interact with your profile.</p>
                <div className="mt-6 flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#080d19] p-4">
                  <div>
                    <p className="font-semibold">{isPrivate ? "Private account" : "Public account"}</p>
                    <p className="mt-1 max-w-xl text-sm text-gray-400">{isPrivate ? "Only people you approve as Fans can view your posts. New people must request to become a Fan." : "Anyone signed in can view your posts and become your Fan."}</p>
                  </div>
                  <button type="button" role="switch" aria-checked={isPrivate} disabled={saving} onClick={() => setAccountPrivacy(!isPrivate)} className={"relative h-8 w-14 shrink-0 rounded-full transition " + (isPrivate ? "bg-blue-600" : "bg-gray-600") + " disabled:opacity-50"}>
                    <span className={"absolute top-1 h-6 w-6 rounded-full bg-white transition " + (isPrivate ? "left-7" : "left-1")} />
                  </button>
                </div>
                <p className="mt-3 text-xs text-gray-500">Existing Fans keep access until you remove them. Switching back to public makes your posts visible to everyone.</p>
              </section>
              <section className="rounded-2xl border border-white/10 bg-[#111a2b] p-6">
                <div className="flex items-center justify-between gap-3">
                  <div><h3 className="text-xl font-bold">Fan requests</h3><p className="mt-1 text-sm text-gray-400">Approve or decline people who want to see your private posts.</p></div>
                  <button onClick={() => loadFanRequests(userId)} className="rounded-lg border border-white/10 px-3 py-2 text-sm hover:bg-white/5">Refresh</button>
                </div>
                {incomingFanRequests.length === 0 ? <p className="mt-5 rounded-xl bg-[#080d19] p-5 text-center text-sm text-gray-400">No pending Fan requests.</p> :
                  <div className="mt-4 space-y-3">{incomingFanRequests.map(request => (
                    <div key={request.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#080d19] p-3">
                      <div><p className="font-semibold">{request.requester?.display_name || "RAPTER user"}</p><p className="text-xs text-gray-500">{request.requester?.username ? "@" + request.requester.username : "Wants to become your Fan"}</p></div>
                      <div className="flex gap-2"><button disabled={saving} onClick={() => respondToFanRequest(request, true)} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold disabled:opacity-50">Approve</button><button disabled={saving} onClick={() => respondToFanRequest(request, false)} className="rounded-lg border border-white/15 px-3 py-2 text-sm disabled:opacity-50">Decline</button></div>
                    </div>
                  ))}</div>}
              </section>
            </div>
          )}
          {section === "Activity" && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h2 className="text-3xl font-bold">Activity</h2><p className="mt-1 text-sm text-gray-400">Your latest activity on RAPTER.</p></div>
                <button onClick={() => loadActivity(userId)} disabled={activityLoading} className="rounded-lg border border-white/15 px-4 py-2 text-sm disabled:opacity-50">{activityLoading ? "Refreshing..." : "Refresh"}</button>
              </div>
              {activityLoading && activityItems.length === 0 ? <p className="rounded-2xl border border-white/10 bg-[#111a2b] p-8 text-center text-gray-400">Loading activity...</p> :
                activityItems.length === 0 ? <p className="rounded-2xl border border-white/10 bg-[#111a2b] p-10 text-center text-gray-400">You're all caught up. New Fans, likes, and comments will appear here.</p> :
                <div className="space-y-3">{activityItems.map((item) => {
                  const actorName = item.actor?.display_name || (item.actor?.username ? "@" + item.actor.username : "A RAPTER member");
                  const description = item.type === "fan" ? "became your Fan" : item.type === "like" ? "liked your post" : item.type === "comment" ? "commented on your post" : "interacted with you";
                  return <button key={item.id} onClick={() => openActivityItem(item)} className={`flex w-full items-center gap-3 rounded-2xl border p-4 text-left transition hover:border-blue-500/50 ${item.read_at ? "border-white/10 bg-[#111a2b]" : "border-blue-500/30 bg-blue-500/10"}`}>
                    {item.actor?.avatar_url ? <img src={item.actor.avatar_url} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover"/> : <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-600/20 font-bold text-blue-300">{actorName.charAt(0).toUpperCase()}</span>}
                    <span className="min-w-0 flex-1"><span className="block text-sm text-gray-100"><strong>{actorName}</strong> {description}</span><span className="mt-1 block text-xs text-gray-500">{formatDate(item.created_at)}</span></span>
                    {!item.read_at && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-blue-400" aria-label="Unread"/>}
                  </button>;
                })}</div>
              }
            </div>
          )}


          {section === "Parallel Lives" && (
            <div className="space-y-6">
              <div><h2 className="text-3xl font-bold">⑂ Parallel Lives</h2><p className="mt-2 text-sm text-gray-400">One starting scenario. Many possible futures. Build alternate story paths together.</p></div>
              <section className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">
                <h3 className="font-bold">Start a new story world</h3>
                <input value={parallelTitle} onChange={e=>setParallelTitle(e.target.value.slice(0,100))} maxLength={100} placeholder="Story title" className="mt-3 w-full rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm"/>
                <textarea value={parallelPremise} onChange={e=>setParallelPremise(e.target.value.slice(0,2000))} maxLength={2000} rows={4} placeholder="Set the scene and end with a decision or turning point..." className="mt-3 w-full rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm"/>
                <div className="mt-3 flex items-center justify-between gap-3"><span className="text-xs text-gray-500">{parallelPremise.length}/2000</span><button type="button" onClick={()=>void createParallelLife()} disabled={parallelSaving||!parallelTitle.trim()||!parallelPremise.trim()} className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold disabled:opacity-50">{parallelSaving?"Publishing...":"Create story world"}</button></div>
              </section>
              <div className="space-y-4">
                {parallelLives.length===0?<p className="rounded-xl border border-white/10 bg-[#111a2b] p-6 text-center text-sm text-gray-400">No story worlds yet. Start one and let the community decide what happens next.</p>:parallelLives.map(story=>{
                  const branches=parallelBranches.filter(b=>b.story_id===story.id);
                  const roots=branches.filter(b=>!b.parent_branch_id);
                  const children=branches.filter(b=>b.parent_branch_id);
                  return <article key={story.id} className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">
                    <h3 className="text-xl font-bold">{story.title}</h3><p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-gray-300">{story.premise}</p>
                    <div className="mt-5 space-y-3"><h4 className="text-sm font-semibold text-blue-300">Alternate paths ({branches.length})</h4>
                      {roots.map(root=><div key={root.id} className="rounded-xl border border-white/10 bg-[#080d19] p-4"><p className="whitespace-pre-wrap text-sm leading-6">{root.content}</p><p className="mt-2 text-xs text-gray-500">A possible direction</p>
                        {children.filter(child=>child.parent_branch_id===root.id).map(child=><div key={child.id} className="ml-4 mt-3 rounded-lg border-l-2 border-blue-500/50 bg-white/[0.03] p-3"><p className="whitespace-pre-wrap text-sm leading-6">{child.content}</p><p className="mt-1 text-xs text-gray-500">Branch from this path</p></div>)}
                      </div>)}
                      {branches.filter(b=>!b.parent_branch_id).length===0&&<p className="text-xs text-gray-500">Be the first to add a possible path.</p>}
                    </div>
                    <div className="mt-5 border-t border-white/10 pt-4">
                      <label className="block text-xs text-gray-400">Continue the original scenario or branch from a path
                        <select value={parallelParents[story.id]??""} onChange={e=>setParallelParents(old=>({...old,[story.id]:e.target.value}))} className="mt-2 w-full rounded-lg border border-white/10 bg-[#080d19] p-2.5 text-sm text-white"><option value="">Start a new alternate path</option>{branches.map(branch=><option key={branch.id} value={branch.id}>{branch.content.slice(0,85)}{branch.content.length>85?"…":""}</option>)}</select>
                      </label>
                      <textarea value={parallelDrafts[story.id]??""} onChange={e=>setParallelDrafts(old=>({...old,[story.id]:e.target.value.slice(0,3000)}))} rows={3} maxLength={3000} placeholder="What happens next in this version?" className="mt-3 w-full rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm"/>
                      <button type="button" onClick={()=>void addParallelBranch(story.id)} disabled={parallelSaving||!(parallelDrafts[story.id]??"").trim()} className="mt-3 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold disabled:opacity-50">{parallelSaving?"Adding...":"Add this path"}</button>
                    </div>
                  </article>;
                })}
              </div>
            </div>
          )}

          {section === "Digital Museums" && (
            <div className="museum-world space-y-7">
              <header className="museum-hero">
                <div className="museum-lamp museum-lamp-left" />
                <div className="museum-lamp museum-lamp-right" />
                <p className="museum-kicker">RAPTER · CURATED COLLECTIONS</p>
                <h2 className="museum-heading">The Digital Museum</h2>
                <p className="museum-subtitle">A quiet place for remarkable images, music and stories. Every collection has 16 exhibit spaces.</p>
              </header>

              <div className="museum-browser">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="museum-kicker">EXPLORE THE COLLECTIONS</p>
                    <h3 className="font-serif text-2xl text-amber-50">Museum gallery</h3>
                    <p className="mt-1 text-sm text-amber-100/55">Discover public collections from across RAPTER, or manage your own.</p>
                  </div>
                  <div className="flex rounded-xl border border-amber-100/15 bg-black/20 p-1">
                    <button type="button" onClick={()=>{setMuseumTab("discover");setSelectedMuseumId(null);}} className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${museumTab==="discover"?"bg-amber-100/15 text-amber-50":"text-amber-100/55 hover:text-amber-50"}`}>Discover</button>
                    <button type="button" onClick={()=>{setMuseumTab("mine");setSelectedMuseumId(null);}} className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${museumTab==="mine"?"bg-amber-100/15 text-amber-50":"text-amber-100/55 hover:text-amber-50"}`}>My Museums</button>
                  </div>
                </div>
                <input value={museumSearch} onChange={event=>setMuseumSearch(event.target.value)} placeholder="Search museums by title or theme..." aria-label="Search museums" className="museum-input mt-4 w-full"/>
              </div>

              {museumTab==="discover" && !selectedMuseumId && (
                <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {visibleMuseums.map(museum=>{
                    const items=museumItems.filter(item=>item.museum_id===museum.id);
                    const first=items[0];
                    const linked=first?.content_type==="post"?posts.find(post=>post.id===first.post_id):undefined;
                    const cover=linked?.image_url || first?.media_display_url || first?.media_url || first?.image_url || "";
                    return <button key={museum.id} type="button" onClick={()=>setSelectedMuseumId(museum.id)} className="group overflow-hidden rounded-2xl border border-amber-100/15 bg-[#17120d]/90 text-left transition hover:-translate-y-1 hover:border-amber-200/40 hover:shadow-[0_18px_50px_rgba(0,0,0,.35)]">
                      <div className="relative flex h-44 items-center justify-center overflow-hidden bg-gradient-to-br from-[#59432a] via-[#241b12] to-[#100d09]">
                        {cover ? <img src={cover} alt="" loading="lazy" className="h-full w-full object-cover opacity-80 transition duration-500 group-hover:scale-105"/> : <div className="text-center text-5xl text-amber-100/50">{first?.content_type==="music"?"♫":"◇"}</div>}
                        <span className="absolute right-3 top-3 rounded-full border border-emerald-200/25 bg-black/60 px-3 py-1 text-[10px] font-semibold tracking-wider text-emerald-100">PUBLIC</span>
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-4 pt-12"><p className="museum-kicker">COLLECTION · {items.length}/16 EXHIBITS</p><h4 className="font-serif text-xl text-amber-50">{museum.title}</h4></div>
                      </div>
                      <div className="flex items-center justify-between gap-3 p-4"><p className="line-clamp-2 min-h-10 flex-1 text-sm text-amber-100/60">{museum.description || "A curated RAPTER collection."}</p><span className="shrink-0 text-sm font-semibold text-amber-200">Explore →</span></div>
                    </button>;
                  })}
                  {visibleMuseums.length===0 && <div className="museum-empty sm:col-span-2 xl:col-span-3"><span className="text-4xl">◇</span><p className="mt-3 font-semibold text-amber-50">No public museums found</p><p className="mt-1 text-sm text-amber-100/55">{museumSearch.trim()?"Try another search.":"When someone makes a museum public, it will appear here."}</p></div>}
                </section>
              )}

              {museumTab==="mine" && (
                <section className="museum-create-panel">
                  <div>
                    <p className="museum-kicker">NEW COLLECTION</p>
                    <h3 className="text-xl font-semibold text-amber-50">Open a new gallery</h3>
                    <p className="mt-1 text-sm text-amber-100/60">New museums start private. You can make one public whenever it is ready.</p>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1.5fr_auto]">
                    <input value={museumTitle} onChange={e=>setMuseumTitle(e.target.value.slice(0,100))} maxLength={100} placeholder="Museum name" aria-label="Museum name" className="museum-input"/>
                    <input value={museumDescription} onChange={e=>setMuseumDescription(e.target.value.slice(0,500))} maxLength={500} placeholder="Gallery theme or description" aria-label="Museum description" className="museum-input"/>
                    <button type="button" onClick={()=>void createMuseum()} disabled={museumSaving||!museumTitle.trim()} className="museum-action">{museumSaving?"Creating...":"Create museum"}</button>
                  </div>
                </section>
              )}

              {selectedMuseumId && (
                <button type="button" onClick={()=>setSelectedMuseumId(null)} className="rounded-xl border border-amber-100/15 px-4 py-2 text-sm text-amber-100/80 transition hover:bg-amber-100/10">← Back to {museumTab==="discover"?"all public museums":"My Museums"}</button>
              )}

              {visibleMuseums.length===0 ? (
                <div className="museum-empty"><span className="text-4xl">◇</span><p className="mt-3 font-semibold text-amber-50">{museumTab==="mine"?"You have not created a museum yet":"No museum collections to display"}</p><p className="mt-1 text-sm text-amber-100/55">{museumTab==="mine"?"Create your first museum above.":"Public museums will appear here when their owners publish them."}</p></div>
              ) : (
                <div className="space-y-8">
                  {visibleMuseums.map(museum=>{
                    const items=museumItems.filter(item=>item.museum_id===museum.id);
                    const draft=museumItemDrafts[museum.id]??{title:"",description:"",content_type:"image" as const,media_url:"",post_id:""};
                    const full=items.length>=16;
                    return (
                      <article key={museum.id} className="museum-gallery">
                        <div className="museum-gallery-header">
                          <div className="min-w-0 flex-1"><p className="museum-kicker">EXHIBITION HALL</p><h3 className="museum-gallery-title">{museum.title}</h3>{museum.description&&<p className="mt-2 max-w-2xl text-sm text-amber-100/65">{museum.description}</p>}{museum.owner_id===userId&&<div className="mt-3 flex flex-wrap items-center gap-3"><span className={`rounded-full border px-3 py-1 text-xs font-semibold ${museum.is_private?"border-amber-200/25 bg-amber-200/10 text-amber-100":"border-emerald-300/25 bg-emerald-300/10 text-emerald-200"}`}>{museum.is_private?"🔒 Private museum":"🌐 Public museum"}</span><button type="button" onClick={()=>void toggleMuseumPrivacy(museum)} disabled={museumSaving} className="rounded-lg border border-amber-200/20 px-3 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-amber-100/10 disabled:opacity-50">{museum.is_private?"Make public":"Make private"}</button></div>}</div>
                          <div className="museum-counter"><strong>{items.length}</strong><span>/ 16<br/>EXHIBITS</span></div>
                        </div>

                        <div className="museum-wall">
                          {items.length===0 ? <div className="museum-empty col-span-full"><p className="font-semibold text-amber-50">No exhibits displayed yet</p><p className="mt-1 text-sm text-amber-100/55">The first piece will light up this hall.</p></div> : items.map((item,index)=>{
                            const linkedPost= item.content_type==="post" ? posts.find(post=>post.id===item.post_id) : undefined;
                            const kind=item.content_type || "image";
                            return (
                              <figure key={item.id} className="museum-exhibit">
                                <div className="museum-glass" role="button" tabIndex={0} aria-label={`Expand exhibit ${item.title}`} onClick={() => setExpandedMuseumExhibit({ museumId: museum.id, index })} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setExpandedMuseumExhibit({ museumId: museum.id, index }); } }}>
                                  <div className="museum-frame-inner">
                                    {kind==="post" ? (
                                      <div className="museum-post-art">
                                        {linkedPost?.image_url&&<img src={linkedPost.image_url} alt={item.title} referrerPolicy="no-referrer" loading="lazy" decoding="async" className="museum-art-image"/>}
                                        {linkedPost?.content&&<p className="museum-post-copy">{linkedPost.content}</p>}
                                        {linkedPost?.audio_url&&<audio controls preload="none" src={linkedPost.audio_url} className="w-full"/>}
                                        {!linkedPost&&<p className="text-sm text-amber-100/60">This linked post is no longer available.</p>}
                                      </div>
                                    ) : kind==="music" ? (
                                      <div className="museum-music-art"><span className="museum-music-disc">♫</span><p className="mt-4 text-xs tracking-[0.28em] text-amber-100/55">SOUND EXHIBIT</p>{item.media_url&&<audio controls preload="none" src={item.media_display_url||item.media_url||""} className="mt-4 w-full" onClick={event=>event.stopPropagation()}/>}</div>
                                    ) : item.media_display_url||item.media_url||item.image_url ? (
                                      brokenMuseumMediaIds.includes(item.id) ? <div className="museum-empty-art"><span>◇</span><p>IMAGE COULD NOT LOAD</p><a href={item.media_display_url||item.media_url||item.image_url||""} target="_blank" rel="noreferrer" onClick={event=>event.stopPropagation()} className="mt-3 text-xs underline text-amber-100">Open image link</a></div> : <img src={item.media_display_url||item.media_url||item.image_url||""} alt={item.title} referrerPolicy="no-referrer" loading="lazy" decoding="async" onError={()=>setBrokenMuseumMediaIds(old=>old.includes(item.id)?old:[...old,item.id])} className="museum-art-image"/>
                                    ) : (
                                      <div className="museum-empty-art"><span>✧</span><p>CURATED OBJECT</p></div>
                                    )}
                                  </div>
                                  <span className="museum-glass-shine"/>
                                </div>
                                <figcaption className="museum-caption"><span className="museum-object-number">EXHIBIT {String(index+1).padStart(2,"0")}</span><h4>{item.title}</h4>{item.description&&<p>{item.description}</p>}<span className="museum-type">{kind.toUpperCase()}</span>{museum.owner_id===userId&&<button type="button" onClick={event=>{event.stopPropagation();void removeMuseumExhibit(item);}} className="museum-remove-exhibit" aria-label={`Remove ${item.title} from museum`}>Remove exhibit</button>}</figcaption>
                              </figure>
                            );
                          })}
                        </div>

                        {museum.owner_id===userId&&(
                          <div className="museum-curator">
                            <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="font-semibold text-amber-50">Curator desk</h4><p className="mt-1 text-xs text-amber-100/55">Add an image, a music piece, or a RAPTER post as an exhibit.</p></div><span className="text-xs text-amber-100/60">{16-items.length} spaces remaining</span></div>
                            {full ? <p className="mt-4 rounded-xl border border-amber-200/15 bg-black/20 p-4 text-sm text-amber-100/70">This gallery is full. All 16 exhibit spaces are occupied.</p> : (
                              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                <input value={draft.title} onChange={e=>setMuseumItemDrafts(old=>({...old,[museum.id]:{...draft,title:e.target.value.slice(0,100)}}))} maxLength={100} placeholder="Exhibit title" aria-label="Exhibit title" className="museum-input"/>
                                <select value={draft.content_type} onChange={e=>setMuseumItemDrafts(old=>({...old,[museum.id]:{...draft,content_type:e.target.value as "image"|"music"|"post",media_url:"",post_id:""}}))} aria-label="Exhibit type" className="museum-input"><option value="image">Image</option><option value="music">Music / audio</option><option value="post">RAPTER post</option></select>
                                <textarea value={draft.description} onChange={e=>setMuseumItemDrafts(old=>({...old,[museum.id]:{...draft,description:e.target.value.slice(0,1000)}}))} maxLength={1000} rows={2} placeholder="Exhibit note or description" aria-label="Exhibit description" className="museum-input sm:col-span-2"/>
                                {draft.content_type==="post" ? (
                                  <select value={draft.post_id} onChange={e=>setMuseumItemDrafts(old=>({...old,[museum.id]:{...draft,post_id:e.target.value}}))} aria-label="Choose a RAPTER post" className="museum-input sm:col-span-2"><option value="">Choose one of your loaded RAPTER posts</option>{posts.filter(post=>post.user_id===userId).map(post=><option key={post.id} value={post.id}>{(post.content||"Post").slice(0,90)}</option>)}</select>
                                ) : (
                                  <>
                                    <input value={draft.media_url} onChange={e=>setMuseumItemDrafts(old=>({...old,[museum.id]:{...draft,media_url:e.target.value.slice(0,1000)}}))} placeholder={draft.content_type==="music"?"Direct audio file URL (https://)":"Direct image file URL (https://)"} aria-label={draft.content_type==="music"?"Audio URL":"Image URL"} className="museum-input sm:col-span-2"/>
                                    <p className="sm:col-span-2 -mt-1 text-xs leading-relaxed text-amber-100/55">{draft.content_type==="music"?"Use a direct audio-file link.":"Use a direct image-file link ending in .jpg, .png, .webp, or a public image-host link. A product page or webpage URL is not an image file. Google Drive and Dropbox share links are converted automatically when possible."}</p>
                                  </>
                                )}
                                <label className="sm:col-span-2 block cursor-pointer rounded-xl border border-dashed border-amber-200/30 bg-black/20 p-3 text-sm text-amber-100/80 hover:bg-black/30">{museumFiles[museum.id] ? `Selected file: ${museumFiles[museum.id]?.name}` : draft.content_type==="music" ? "Choose audio file (max 15 MB)" : "Choose image file (max 8 MB)"}<input type="file" accept={draft.content_type==="music"?"audio/*":"image/*"} className="hidden" onChange={event=>{const file=event.target.files?.[0]||null;setMuseumFiles(old=>({...old,[museum.id]:file}));event.currentTarget.value="";}}/></label><button type="button" onClick={()=>void addMuseumItem(museum.id)} disabled={museumSaving||!draft.title.trim()||(draft.content_type==="post"?!draft.post_id:!draft.media_url.trim()&&!museumFiles[museum.id])} className="museum-action sm:col-span-2">{museumSaving?"Saving exhibit...":"Place exhibit in gallery"}</button>
                              </div>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {section === "Time Capsule" && (
            <div className="space-y-6">
              <div><h2 className="text-3xl font-bold">⌛ Time Capsule</h2><p className="mt-2 text-sm text-gray-400">Write something for your future self, or seal a message for a community to open later.</p></div>
              <section className="rounded-2xl border border-white/10 bg-[#111a2b] p-5 sm:p-6">
                <h3 className="text-lg font-bold">Create a capsule</h3>
                <div className="mt-4 space-y-3">
                  <input value={capsuleTitle} onChange={e=>setCapsuleTitle(e.target.value.slice(0,100))} maxLength={100} placeholder="Give your capsule a title" className="w-full rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm outline-none focus:border-blue-500"/>
                  <textarea value={capsuleMessage} onChange={e=>setCapsuleMessage(e.target.value.slice(0,4000))} maxLength={4000} rows={5} placeholder="Write a message to your future self or community..." className="w-full resize-y rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm outline-none focus:border-blue-500"/>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs text-gray-400">Unlock date and time<input type="datetime-local" value={capsuleUnlockAt} onChange={e=>setCapsuleUnlockAt(e.target.value)} min={new Date(Date.now()+60000).toISOString().slice(0,16)} className="mt-2 w-full rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm text-white"/></label>
                    <label className="text-xs text-gray-400">Who can open it?<select value={capsuleCommunityId} onChange={e=>setCapsuleCommunityId(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm text-white"><option value="">Only me</option>{communities.filter(c=>communityMemberIds.includes(c.id)).map(c=><option key={c.id} value={c.id}>Community: {c.name}</option>)}</select></label>
                  </div>
                  <div className="flex items-center justify-between gap-3"><span className="text-xs text-gray-500">{capsuleMessage.length}/4000 characters</span><button type="button" onClick={()=>void createCapsule()} disabled={capsuleSaving||!capsuleTitle.trim()||!capsuleMessage.trim()||!capsuleUnlockAt} className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold hover:bg-blue-500 disabled:opacity-50">{capsuleSaving?"Sealing...":"Seal Time Capsule"}</button></div>
                </div>
              </section>
              <section className="space-y-3">
                <div className="flex items-center justify-between"><h3 className="text-xl font-bold">Your capsules</h3><button type="button" onClick={()=>void loadCapsules()} className="rounded-lg border border-white/15 px-3 py-2 text-xs hover:bg-white/5">Refresh</button></div>
                {capsules.length===0?<p className="rounded-2xl border border-white/10 bg-[#111a2b] p-8 text-center text-sm text-gray-400">No capsules yet. Create your first one above.</p>:capsules.map(c=>{
                  const unlocked=new Date(c.unlock_at).getTime()<=Date.now();
                  const community=communities.find(x=>x.id===c.community_id);
                  return <article key={c.id} className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-bold">{c.title}</h4><span className={"rounded-full px-3 py-1 text-xs "+(unlocked?"bg-emerald-500/10 text-emerald-300":"bg-amber-500/10 text-amber-300")}>{unlocked?"Unlocked":"Sealed"}</span></div>
                    <p className="mt-2 text-xs text-gray-500">{community?"Community: "+community.name:"Private · Only you"} · {unlocked?"Unlocked":"Opens"} {new Date(c.unlock_at).toLocaleString()}</p>
                    {unlocked?<p className="mt-4 whitespace-pre-wrap break-words text-sm leading-7 text-gray-200">{c.message}</p>:<p className="mt-4 text-sm text-gray-500">🔒 This message stays hidden until its unlock date.</p>}
                  </article>;
                })}
              </section>
            </div>
          )}

          {section === "Mystery Connections" && (
            <div className="space-y-6">
              <div><h2 className="text-3xl font-bold">✧ Mystery Connections</h2><p className="mt-2 text-sm text-gray-400">Meet people through shared interests. Your profile stays hidden until both people agree to connect.</p></div>
              <section className="rounded-2xl border border-white/10 bg-[#111a2b] p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-lg font-bold">Your discovery settings</h3><p className="mt-1 text-xs text-gray-400">Opt in or pause discovery whenever you want.</p></div><span className={"rounded-full px-3 py-1 text-xs "+(mysteryEnabled?"bg-emerald-500/10 text-emerald-300":"bg-white/10 text-gray-400")}>{mysteryEnabled?"Opted in":"Paused"}</span></div>
                <label className="mt-4 block text-sm text-gray-300">Interests (comma separated, up to 8)<input value={mysteryInterestsText} onChange={e=>setMysteryInterestsText(e.target.value.slice(0,500))} placeholder="e.g. coding, astronomy, drawing, chess" className="mt-2 w-full rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm outline-none focus:border-blue-500"/></label>
                <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={()=>void saveMysteryProfile(true)} disabled={mysteryBusyId==="profile"} className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold disabled:opacity-50">{mysteryBusyId==="profile"?"Saving...":"Save & enable"}</button><button type="button" onClick={()=>void saveMysteryProfile(false)} disabled={mysteryBusyId==="profile"} className="rounded-xl border border-white/15 px-4 py-2.5 text-sm hover:bg-white/5 disabled:opacity-50">Pause discovery</button><button type="button" onClick={()=>void findMysteryMatches()} disabled={!mysteryEnabled} className="rounded-xl border border-blue-500/30 px-4 py-2.5 text-sm text-blue-300 hover:bg-blue-500/10 disabled:opacity-40">Find matches</button></div>
                <p className="mt-3 text-xs leading-5 text-gray-500">Only shared interests and a random alias are shown before acceptance. No public profile link or contact details are shared. Never include personal contact information in your interests.</p>
              </section>
              <section className="space-y-3"><h3 className="text-xl font-bold">People with shared interests</h3>
                {!mysteryEnabled?<p className="rounded-xl border border-white/10 bg-[#111a2b] p-5 text-sm text-gray-400">Enable discovery above to see possible matches.</p>:mysteryMatches.length===0?<p className="rounded-xl border border-white/10 bg-[#111a2b] p-5 text-sm text-gray-400">No new matches yet. Try adding more interests or check again later.</p>:mysteryMatches.map((match,index)=><article key={match.match_token} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#111a2b] p-4"><div><p className="font-semibold">Mystery member #{index+1}</p><p className="mt-1 text-xs text-gray-400">Shared interests: {match.shared_interests.join(", ")}</p></div><button type="button" onClick={()=>void requestMysteryConnection(match.match_token)} disabled={Boolean(mysteryBusyId)} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold disabled:opacity-50">{mysteryBusyId===match.match_token?"Sending...":"Request connection"}</button></article>)}
              </section>
              <section className="space-y-3"><div className="flex items-center justify-between"><h3 className="text-xl font-bold">Your connection requests</h3><button type="button" onClick={()=>void loadMysteryData()} className="rounded-lg border border-white/15 px-3 py-2 text-xs">Refresh</button></div>
                {mysteryRequests.length===0?<p className="rounded-xl border border-white/10 bg-[#111a2b] p-5 text-sm text-gray-400">No mystery requests yet.</p>:mysteryRequests.map(req=><article key={req.request_id} className="rounded-xl border border-white/10 bg-[#111a2b] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{req.direction==="received"?"Someone wants to connect with you":"Your request"}</p><span className="text-xs capitalize text-gray-400">{req.status}</span></div><p className="mt-1 text-xs text-gray-500">Shared interests: {req.shared_interests.join(", ")||"Not specified"}</p>{req.status==="pending"&&req.direction==="received"&&<div className="mt-3 flex gap-2"><button type="button" onClick={()=>void respondMysteryConnection(req.request_id,true)} disabled={Boolean(mysteryBusyId)} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold disabled:opacity-50">Accept</button><button type="button" onClick={()=>void respondMysteryConnection(req.request_id,false)} disabled={Boolean(mysteryBusyId)} className="rounded-lg border border-white/15 px-4 py-2 text-xs disabled:opacity-50">Decline</button></div>}{req.status==="accepted"&&req.revealed_user_id&&<button type="button" onClick={()=>void openRevealedMysteryProfile(req.revealed_user_id!)} className="mt-3 rounded-lg border border-blue-500/30 px-4 py-2 text-xs text-blue-300 hover:bg-blue-500/10">View connected profile</button>}</article>)}
              </section>
            </div>
          )}

          {section === "Messages" && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3"><div><h2 className="text-3xl font-bold">Messages</h2><p className="mt-1 text-sm text-gray-400">Private chats between mutual fans.</p></div><button onClick={()=>loadConversations(userId)} className="rounded-lg border border-white/15 px-4 py-2 text-sm">Refresh</button></div>
              <div className="grid min-h-[520px] gap-4 md:grid-cols-[minmax(220px,0.8fr)_minmax(0,1.6fr)]">
                <aside className="rounded-2xl border border-white/10 bg-[#111a2b] p-3"><h3 className="px-2 py-2 font-semibold">Conversations</h3>
                  {messagesLoading&&conversations.length===0?<p className="p-4 text-sm text-gray-400">Loading...</p>:conversations.length===0?<p className="p-4 text-sm text-gray-400">No chats yet. Open someone's profile and press Message. You must both be Fans of each other.</p>:conversations.map(chat=><button key={chat.id} onClick={()=>openConversation(chat)} className={`flex w-full items-center gap-3 rounded-xl p-3 text-left hover:bg-white/5 ${activeConversationId===chat.id?"bg-blue-600/15":""}`}>{chat.otherProfile?.avatar_url?<img src={chat.otherProfile.avatar_url} alt="" className="h-10 w-10 rounded-full object-cover"/>:<span className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-600/20 text-blue-300">R</span>}<span className="truncate text-sm font-semibold">{chat.otherProfile?.display_name||chat.otherProfile?.username||"RAPTER user"}</span>{unreadByConversation[chat.id] ? <span className="ml-auto rounded-full bg-blue-600 px-2 py-0.5 text-xs text-white">{unreadByConversation[chat.id]}</span> : null}</button>)}
                </aside>
                <section className="flex min-h-[520px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#111a2b]">
                  {activeConversationId?<><header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4"><span className="font-semibold">{conversations.find(x=>x.id===activeConversationId)?.otherProfile?.display_name||conversations.find(x=>x.id===activeConversationId)?.otherProfile?.username||"Conversation"}</span><div className="flex items-center gap-2">{selectedMessageIds.length>0?<><span className="text-xs text-gray-400">{selectedMessageIds.length} selected</span><button type="button" onClick={deleteSelectedMessages} disabled={deletingSelectedMessages} className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{deletingSelectedMessages?"Deleting...":"Delete selected"}</button><button type="button" onClick={()=>setSelectedMessageIds([])} className="rounded-lg border border-white/15 px-3 py-2 text-xs">Cancel</button></>:<button type="button" onClick={()=>setSelectedMessageIds(conversationMessages.map(item=>item.id))} disabled={!conversationMessages.length} className="rounded-lg border border-white/15 px-3 py-2 text-xs disabled:opacity-40">Select all</button>}</div></header>
                    <div className="messages-scrollbar flex-1 space-y-3 overflow-y-auto p-4 [scrollbar-width:thin] [scrollbar-color:#3b82f6_#080d19] [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-track]:bg-[#080d19] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-blue-500 hover:[&::-webkit-scrollbar-thumb]:bg-blue-400">
                      {messagesLoading ? <p className="py-8 text-center text-sm text-gray-400">Loading messages...</p> :
                        conversationMessages.length===0 ? <p className="py-12 text-center text-sm text-gray-400">Say hello to start the conversation.</p> :
                        conversationMessages.map(item => {
                          const sharedPost = item.shared_post_id ? posts.find(post => post.id === item.shared_post_id) : undefined;
                          return <div key={item.id} className={`flex items-center gap-2 ${item.sender_id===userId?"justify-end":"justify-start"}`}>
                            <input type="checkbox" aria-label="Select message" checked={selectedMessageIds.includes(item.id)} onChange={event=>setSelectedMessageIds(current=>event.target.checked?[...current,item.id]:current.filter(id=>id!==item.id))} className="h-4 w-4 shrink-0 cursor-pointer accent-blue-500" />
                            <div className={`max-w-[85%] min-w-[120px] rounded-2xl px-4 py-3 ${item.sender_id===userId?"bg-blue-600 text-white":"bg-[#080d19] text-gray-200"} ${selectedMessageIds.includes(item.id)?"ring-2 ring-blue-300":""}`}>
                              {item.message_type === "image" && item.attachment_url ? <div>
                                <img src={item.attachment_url} alt={item.attachment_name || "Shared image"} className="max-h-80 w-full rounded-xl object-contain" />
                                {item.attachment_name && <p className="mt-2 text-xs opacity-80">{item.attachment_name}</p>}
                              </div> : null}
                              {item.message_type === "song" ? <div className="min-w-[220px]">
                                <p className="mb-2 text-sm font-semibold">♫ {item.attachment_name || "Shared song"}</p>
                                {item.attachment_url ? <audio controls preload="metadata" src={item.attachment_url} className="w-full" /> : <p className="text-xs opacity-70">Audio unavailable</p>}
                              </div> : null}
                              {item.message_type === "post" ? <button type="button" onClick={() => sharedPost && setSelectedPostId(sharedPost.id)} className="block w-full rounded-xl border border-white/15 p-3 text-left hover:bg-white/5">
                                <p className="mb-2 text-xs font-semibold uppercase tracking-wide opacity-70">Shared a RAPTER post</p>
                                {sharedPost?.image_url ? <img src={sharedPost.image_url} alt="Shared post" className="mb-2 max-h-48 w-full rounded-lg object-contain" /> : null}
                                <p className="whitespace-pre-wrap break-words text-sm">{sharedPost?.content || (sharedPost ? "Open shared post" : "This post is no longer available.")}</p>
                                {sharedPost?.author ? <p className="mt-2 text-xs opacity-70">{sharedPost.author.display_name || sharedPost.author.username || "RAPTER user"}</p> : null}
                              </button> : null}
                              {item.message_type === "text" && item.content ? <p className="whitespace-pre-wrap break-words text-sm leading-6">{item.content}</p> : null}
                              {item.content && (item.message_type === "image" || item.message_type === "song") ? <p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.content}</p> : null}
                              <p className="mt-2 text-right text-[10px] opacity-60">{formatDate(item.created_at)}{item.sender_id===userId ? (item.read_at ? " · Seen" : " · Sent") : ""}</p>
                            </div>
                          </div>;
                        })}
                    </div>
                    <div className="space-y-3 border-t border-white/10 p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="cursor-pointer rounded-lg border border-white/15 px-3 py-2 text-xs hover:bg-white/5">
                          Image
                          <input type="file" accept="image/*" className="hidden" disabled={sendingMessage} onChange={event => { const file = event.target.files?.[0]; if (file) void sendMessageAttachment(file, "image"); event.currentTarget.value = ""; }} />
                        </label>
                        <label className="cursor-pointer rounded-lg border border-white/15 px-3 py-2 text-xs hover:bg-white/5">
                          Song
                          <input type="file" accept="audio/*" className="hidden" disabled={sendingMessage} onChange={event => { const file = event.target.files?.[0]; if (file) void sendMessageAttachment(file, "song"); event.currentTarget.value = ""; }} />
                        </label>

                      </div>
                      <form onSubmit={e=>{e.preventDefault();sendDirectMessage();}} className="flex gap-2">
                        <input value={dmDraft} onChange={e=>setDmDraft(e.target.value.slice(0,2000))} maxLength={2000} placeholder="Write a message..." className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#080d19] px-4 py-3 text-sm outline-none focus:border-blue-500"/>
                        <button type="submit" disabled={sendingMessage||!dmDraft.trim()} className="rounded-xl bg-blue-600 px-5 text-sm font-semibold disabled:opacity-50">{sendingMessage?"Sending...":"Send"}</button>
                      </form>
                    </div>
                  </>:<div className="flex flex-1 flex-col items-center justify-center p-8 text-center"><span className="text-4xl">✉</span><h3 className="mt-4 text-lg font-semibold">Your messages</h3><p className="mt-2 text-sm text-gray-400">Choose a conversation or visit a profile and press Message.</p></div>}
                </section>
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

              <div className="mt-7 space-y-8">
                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-lg font-bold">People</h3>
                    <span className="text-xs text-gray-500">{searchResults.length} found</span>
                  </div>
                  <div className="space-y-3">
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
                          <img src={person.avatar_url} alt={person.display_name || "User profile"} className="h-11 w-11 rounded-full object-cover" />
                        ) : (
                          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-600/20 font-bold text-blue-400">
                            {(person.display_name || person.username || "?").charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <p className="font-semibold">{person.display_name || "RAPTER user"}</p>
                          <p className="text-sm text-gray-400">{person.username ? `@${person.username}` : "No username yet"}</p>
                          {person.bio && <p className="mt-1 text-sm text-gray-400">{person.bio}</p>}
                        </div>
                      </div>
                    ))}
                    {searchResults.length === 0 && searchText.trim() !== "" && !searching && (
                      <p className="rounded-xl border border-white/10 bg-[#111a2b] p-4 text-sm text-gray-500">No matching people.</p>
                    )}
                  </div>
                </section>

                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-lg font-bold">Communities</h3>
                    <span className="text-xs text-gray-500">{communitySearchResults.length} found</span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {communitySearchResults.map((community) => (
                      <article key={community.id} className="rounded-xl border border-white/10 bg-[#111a2b] p-4">
                        <div className="flex items-start gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600/15 text-lg text-blue-300">◇</div>
                          <div className="min-w-0">
                            <h4 className="font-semibold">{community.name}</h4>
                            <p className="text-xs text-gray-500">/{community.slug} · {community.member_count} members</p>
                          </div>
                        </div>
                        <p className="mt-3 line-clamp-2 text-sm text-gray-400">{community.description || "A community space on RAPTER."}</p>
                        <button
                          onClick={() => { setSelectedCommunity(community); setSection("Communities"); }}
                          className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold hover:bg-blue-500"
                        >
                          Open community
                        </button>
                      </article>
                    ))}
                    {communitySearchResults.length === 0 && searchText.trim() !== "" && !searching && (
                      <p className="rounded-xl border border-white/10 bg-[#111a2b] p-4 text-sm text-gray-500">No matching communities.</p>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}

          {section === "Trending Posts" && (
            <div>
              <h2 className="mb-2 text-3xl font-bold">Trending Posts</h2>
              <p className="mb-6 text-sm text-gray-400">Popular posts ranked by likes, comments, and views.</p>
              <div className="rapter-masonry">
                {trendingPosts.map((post, index) => (
                  <article key={post.id} className="rapter-masonry-card mb-4 break-inside-avoid rounded-2xl border border-white/10 bg-[#111a2b] p-4">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <button onClick={() => post.author && openPublicProfile(post.author)} className="text-left text-sm font-semibold">{post.author?.display_name || post.author?.username || "RAPTER user"}</button>
                      <span className="text-xs font-bold text-blue-300"># {index + 1}</span>
                    </div>
                    {post.content && <p className="mb-3 whitespace-pre-wrap break-words text-sm leading-6 text-gray-200">{post.content}</p>}
                    {post.image_url && <img src={post.image_url} alt="Trending post" className="mb-3 max-h-[460px] w-full rounded-xl object-contain" />}
                    {post.audio_url && <audio controls preload="none" src={post.audio_url} className="mb-3 w-full" />}
                    <div className="flex flex-wrap gap-4 border-t border-white/10 pt-3 text-xs text-gray-400">
                      <button onClick={() => toggleLike(post.id)} disabled={liking.includes(post.id)}>{liked.includes(post.id) ? "♥ Liked" : "♡ Like"} · {post.like_count ?? 0}</button>
                      <button onClick={() => setOpenCommentsPostId(post.id)}>Comments · {(post.comments ?? []).length}</button>
                      <button type="button" onClick={() => setSharePostTargetId(post.id)} className="hover:text-blue-300">↗ Share</button>
                      <span>Views · {post.view_count ?? 0}</span>
                    </div>
                  </article>
                ))}
              </div>
              {trendingPosts.length === 0 && <p className="rounded-xl border border-white/10 bg-[#111a2b] p-6 text-center text-sm text-gray-400">No posts to trend yet.</p>}
            </div>
          )}

          {section === "Create Post" && (
            <section className="mx-auto max-w-3xl">
              <div className="mb-6">
                <h2 className="text-2xl font-bold sm:text-3xl">Create a post</h2>
                <p className="mt-1 text-sm text-gray-400">Share an update, photo or song with your RAPTER community.</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#111a2b] p-4 shadow-xl sm:p-5 md:p-6">
                <label className="mb-2 block text-sm font-semibold text-gray-200" htmlFor="rapter-post-text">What's happening in your world?</label>
                <textarea
                  id="rapter-post-text"
                  value={postText}
                  onChange={(e) => setPostText(e.target.value)}
                  placeholder="Write something worth sharing..."
                  rows={7}
                  className="w-full resize-y rounded-xl border border-white/10 bg-[#080d19] p-4 text-sm outline-none focus:border-blue-500"
                />
                {postFile && <p className="mt-2 text-xs text-blue-300">Selected image: {postFile.name}</p>}
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <input value={musicTitle} onChange={e => setMusicTitle(e.target.value.slice(0,120))} maxLength={120} placeholder="Song title (optional)" className="rounded-lg border border-white/10 bg-[#080d19] px-3 py-3 text-sm" />
                  <input value={musicArtist} onChange={e => setMusicArtist(e.target.value.slice(0,120))} maxLength={120} placeholder="Artist name (optional)" className="rounded-lg border border-white/10 bg-[#080d19] px-3 py-3 text-sm" />
                </div>
                {postAudioFile && <p className="mt-2 text-xs text-blue-300">Selected song: {postAudioFile.name}</p>}
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <label className="cursor-pointer rounded-lg border border-white/10 px-4 py-3 text-sm text-gray-300 hover:bg-white/5">
                    Add image
                    <input type="file" accept="image/*" onChange={(e) => setPostFile(e.target.files?.[0] ?? null)} className="hidden" />
                  </label>
                  <label className="cursor-pointer rounded-lg border border-blue-500/30 px-4 py-3 text-sm text-blue-300 hover:bg-blue-500/10">
                    Add song
                    <input type="file" accept="audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav,audio/webm,audio/flac" onChange={e => setPostAudioFile(e.target.files?.[0] ?? null)} className="hidden" />
                  </label>
                  <button onClick={() => createPost()} disabled={saving} className="ml-auto rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold hover:bg-blue-500 disabled:opacity-50">
                    {saving ? "Publishing..." : "Publish post"}
                  </button>
                </div>
              </div>
            </section>
          )}

          {(section === "Home" || section === "History") && (
            <>
              <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="text-3xl font-bold">
                    {section === "History" ? "Your Post History" : "Your Feed"}
                  </h2>
                  <p className="mt-1 text-sm text-gray-400">
                    {section === "History"
                      ? "All the posts you have published."
                      : showAllFeedPosts
                        ? <>Viewing all {posts.length} available posts.</>
                        : "A varied selection of posts from across RAPTER."}
                  </p>
                </div>
                {section === "Home" && posts.length > 12 && (
                  <button
                    type="button"
                    onClick={() => setShowAllFeedPosts((current) => !current)}
                    className="rounded-xl border border-blue-500/40 px-4 py-2 text-sm font-semibold text-blue-300 transition hover:bg-blue-500/10"
                  >
                    {showAllFeedPosts ? "Back to your feed" : <>View all {posts.length} posts</>}
                  </button>
                )}
              </div>

              {section === "Home" && (
                <div className="mb-6 grid gap-3 sm:grid-cols-2">
                  <button type="button" onClick={()=>{setMessage("");setSection("Parallel Lives");}} className="group rounded-2xl border border-blue-500/25 bg-gradient-to-br from-blue-500/10 to-indigo-500/5 p-4 text-left transition hover:border-blue-400/50 hover:bg-blue-500/10">
                    <span className="text-2xl">⑂</span><span className="mt-2 block font-bold text-white">Parallel Lives</span><span className="mt-1 block text-xs leading-5 text-gray-400">Create branching stories and explore alternate futures.</span><span className="mt-3 block text-xs font-semibold text-blue-300">Open experience →</span>
                  </button>
                  <button type="button" onClick={()=>{setMessage("");setSection("Digital Museums");}} className="group rounded-2xl border border-violet-500/25 bg-gradient-to-br from-violet-500/10 to-fuchsia-500/5 p-4 text-left transition hover:border-violet-400/50 hover:bg-violet-500/10">
                    <span className="text-2xl">▧</span><span className="mt-2 block font-bold text-white">Digital Museums</span><span className="mt-1 block text-xs leading-5 text-gray-400">Build collections and curate exhibits around your interests.</span><span className="mt-3 block text-xs font-semibold text-violet-300">Open experience →</span>
                  </button>
                </div>
              )}

              <div className="rapter-masonry">
                {visiblePosts.map((post) => (
                  <article
                    key={post.id}
                    onMouseEnter={() => recordPostView(post.id)}
                    onTouchStart={() => recordPostView(post.id)}
                    className="rapter-feed-post rapter-masonry-card mb-4 break-inside-avoid rounded-2xl border border-white/10 bg-[#111a2b] p-5"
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
                        <div className="ml-auto flex items-center gap-2">
                          <button type="button" onClick={() => pinPost(post.id)} title={featuredPostId === post.id ? "Unpin from profile" : "Pin to profile"} aria-label={featuredPostId === post.id ? "Unpin post" : "Pin post"} className={`rounded-lg p-2 transition ${featuredPostId === post.id ? "bg-blue-500/20 text-blue-300" : "text-gray-400 hover:bg-white/10 hover:text-white"}`}>
                            <span aria-hidden="true">📌</span>
                          </button>
                          <button type="button" onClick={() => setSelectedPostId(post.id)} title="Open large view" aria-label="Open post in large view" className="rounded-lg p-2 text-gray-400 transition hover:bg-white/10 hover:text-white">⤢</button>
                          <button onClick={() => deletePost(post.id)} className="text-sm text-red-400 hover:text-red-300">Delete</button>
                        </div>
                      )}
                      {post.user_id !== userId && (
                        <button type="button" onClick={() => setSelectedPostId(post.id)} title="Open large view" aria-label="Open post in large view" className="ml-auto rounded-lg p-2 text-gray-400 transition hover:bg-white/10 hover:text-white">⤢</button>
                      )}
                    </div>

                    {post.content && (
                      <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-gray-200">
                        {post.content}
                      </p>
                    )}

                    {post.image_url && <img src={post.image_url} alt="Post image" className="mt-4 max-h-[500px] w-full rounded-xl object-contain" />}
                    {post.audio_url && <div className="mt-4 rounded-xl border border-blue-500/20 bg-blue-500/5 p-4"><p className="mb-2 text-sm font-semibold text-white">♫ {post.music_title || "Song"}{post.music_artist ? ` · ${post.music_artist}` : ""}</p><audio controls preload="none" src={post.audio_url} className="w-full" onPlay={() => recordPostView(post.id)} /></div>}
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
                      <button type="button" onClick={() => setSharePostTargetId(post.id)} className="hover:text-blue-300">↗ Share</button>
                      {post.user_id === userId && <span className="ml-auto">◉ {post.view_count ?? 0} views</span>}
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
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-3xl font-bold">Communities</h2>
                  <p className="mt-2 text-sm text-gray-400">
                    Find your people, share ideas, and build something together.
                  </p>
                </div>
                {selectedCommunity && (
                  <button
                    onClick={() => setSelectedCommunity(null)}
                    className="rounded-xl border border-white/10 px-4 py-2 text-sm text-gray-300 hover:bg-white/5"
                  >
                    ← All communities
                  </button>
                )}
              </div>

              {!selectedCommunity ? (
                <>
                  <div className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">
                    <h3 className="mb-4 text-lg font-semibold">Create a community</h3>
                    <input
                      value={communityName}
                      onChange={(event) => setCommunityName(event.target.value.slice(0, 60))}
                      maxLength={60}
                      placeholder="Community name (3–60 characters)"
                      className="mb-3 w-full rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm outline-none focus:border-blue-500"
                    />
                    <textarea
                      value={communityDescription}
                      onChange={(event) => setCommunityDescription(event.target.value.slice(0, 500))}
                      maxLength={500}
                      rows={3}
                      placeholder="What is this community about?"
                      className="w-full resize-y rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm outline-none focus:border-blue-500"
                    />
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-gray-500">{communityDescription.length}/500</span>
                      <button
                        onClick={createCommunity}
                        disabled={communityLoading || communityName.trim().length < 3}
                        className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold hover:bg-blue-500 disabled:opacity-50"
                      >
                        {communityLoading ? "Please wait..." : "＋ Create community"}
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="mb-4 flex items-center justify-between">
                      <h3 className="text-xl font-bold">Explore communities</h3>
                      <span className="text-xs text-gray-500">{communities.length} spaces</span>
                    </div>
                    {communitiesLoading ? (
                      <p className="py-8 text-center text-sm text-gray-500">Loading communities...</p>
                    ) : communities.length === 0 ? (
                      <p className="rounded-2xl border border-white/10 bg-[#111a2b] p-8 text-center text-gray-400">
                        No communities yet. Create the first one!
                      </p>
                    ) : (
                      <div className="grid gap-4 sm:grid-cols-2">
                        {communities.map((community) => {
                          const isMember = communityMemberIds.includes(community.id);
                          const isOwner = community.created_by === userId;
                          return (
                            <article key={community.id} className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">
                              <div className="mb-3 flex items-start justify-between gap-3">
                                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600/15 text-xl text-blue-300">◇</div>
                                <span className="text-xs text-gray-500">{community.member_count} {community.member_count === 1 ? "member" : "members"}</span>
                              </div>
                              <h4 className="text-lg font-bold">{community.name}</h4>
                              <p className="mt-2 min-h-12 whitespace-pre-wrap text-sm leading-6 text-gray-400">
                                {community.description || "A community space on RAPTER."}
                              </p>
                              <div className="mt-4 flex flex-wrap gap-2">
                                <button
                                  onClick={() => setSelectedCommunity(community)}
                                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold hover:bg-blue-500"
                                >
                                  Open
                                </button>
                                {isOwner ? (
                                  <span className="self-center text-xs text-blue-300">Owner</span>
                                ) : isMember ? (
                                  <button
                                    onClick={() => leaveCommunity(community)}
                                    disabled={communityLoading}
                                    className="rounded-lg border border-white/15 px-4 py-2 text-sm hover:bg-white/5 disabled:opacity-50"
                                  >
                                    Leave
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => joinCommunity(community)}
                                    disabled={communityLoading}
                                    className="rounded-lg border border-blue-500/40 px-4 py-2 text-sm text-blue-300 hover:bg-blue-500/10 disabled:opacity-50"
                                  >
                                    Join
                                  </button>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div>
                  <div className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-widest text-blue-300">RAPTER community</p>
                        <h3 className="mt-2 text-2xl font-bold">{selectedCommunity.name}</h3>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-400">
                          {selectedCommunity.description || "A community space on RAPTER."}
                        </p>
                        <p className="mt-3 text-xs text-gray-500">
                          {communities.find((item) => item.id === selectedCommunity.id)?.member_count ?? selectedCommunity.member_count} members
                        </p>
                      </div>
                      {selectedCommunity.created_by === userId ? (
                        <span className="rounded-lg bg-blue-600/15 px-3 py-2 text-xs text-blue-300">Community owner</span>
                      ) : communityMemberIds.includes(selectedCommunity.id) ? (
                        <button
                          onClick={() => leaveCommunity(selectedCommunity)}
                          disabled={communityLoading}
                          className="rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/5 disabled:opacity-50"
                        >
                          Leave community
                        </button>
                      ) : (
                        <button
                          onClick={() => joinCommunity(selectedCommunity)}
                          disabled={communityLoading}
                          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold disabled:opacity-50"
                        >
                          Join community
                        </button>
                      )}
                    </div>
                  </div>

                  {communityMemberIds.includes(selectedCommunity.id) || selectedCommunity.created_by === userId ? (
                    <>
                      <div className="my-5 rounded-2xl border border-white/10 bg-[#111a2b] p-5">
                        <h4 className="mb-3 font-semibold">Share with this community</h4>
                        <textarea
                          value={postText}
                          onChange={(event) => setPostText(event.target.value)}
                          rows={3}
                          placeholder="Share something with the community..."
                          className="w-full resize-y rounded-xl border border-white/10 bg-[#080d19] p-4 text-sm outline-none focus:border-blue-500"
                        />
                        {postFile && <p className="mt-2 text-xs text-blue-300">Selected image: {postFile.name}</p>}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                          <label className="cursor-pointer rounded-lg border border-white/10 px-4 py-2 text-sm text-gray-300 hover:bg-white/5">Add image<input type="file" accept="image/*" onChange={event => setPostFile(event.target.files?.[0] ?? null)} className="hidden" /></label>
                          <label className="cursor-pointer rounded-lg border border-blue-500/30 px-4 py-2 text-sm text-blue-300">Add song<input type="file" accept="audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav,audio/webm,audio/flac" onChange={event => setPostAudioFile(event.target.files?.[0] ?? null)} className="hidden" /></label>
                          {postAudioFile && <span className="text-xs text-blue-300">{postAudioFile.name}</span>}
                          <button
                            onClick={() => createPost(selectedCommunity.id)}
                            disabled={saving}
                            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold hover:bg-blue-500 disabled:opacity-50"
                          >
                            {saving ? "Publishing..." : "Publish to community"}
                          </button>
                        </div>
                      </div>
                      <div className="my-6 rounded-2xl border border-blue-500/20 bg-[#111a2b] p-5">
                        <p className="mb-3 text-xs font-bold uppercase tracking-widest text-blue-300">Community discussions</p>
                        <input value={discussionTitle} onChange={e => setDiscussionTitle(e.target.value.slice(0,140))} maxLength={140} placeholder="Discussion title" className="mb-3 w-full rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm outline-none focus:border-blue-500" />
                        <textarea value={discussionDraft} onChange={e => setDiscussionDraft(e.target.value.slice(0,10000))} rows={4} maxLength={10000} placeholder="Start a discussion with your community..." className="w-full resize-y rounded-xl border border-white/10 bg-[#080d19] p-3 text-sm outline-none focus:border-blue-500" />
                        <div className="mt-3 flex items-center justify-between gap-3"><span className="text-xs text-gray-500">Start a topic, ask a question, or share an idea.</span><button onClick={createDiscussion} disabled={discussionSubmitting || discussionTitle.trim().length < 3 || !discussionDraft.trim()} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold disabled:opacity-50">{discussionSubmitting ? "Publishing..." : "＋ Start discussion"}</button></div>
                      </div>
                      <div className="mb-7 space-y-4">
                        {discussionsLoading ? <p className="py-6 text-center text-sm text-gray-400">Loading discussions...</p> : communityDiscussions.length === 0 ? <p className="rounded-xl border border-white/10 p-6 text-center text-sm text-gray-400">No discussions yet. Start the first one.</p> : communityDiscussions.map(discussion => {
                          const role = communityRoleById[selectedCommunity.id];
                          const canModerate = selectedCommunity.created_by === userId || role === "owner" || role === "moderator";
                          return <article key={discussion.id} className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
                              {discussion.is_announcement && <span className="rounded-full bg-amber-500/15 px-2 py-1 text-amber-300">Announcement</span>}
                              {discussion.is_pinned && <span className="rounded-full bg-blue-500/15 px-2 py-1 text-blue-300">Pinned</span>}
                              <span>{discussion.author?.display_name || discussion.author?.username || "Community member"} · {formatDate(discussion.created_at)}</span>
                            </div>
                            <h5 className="mt-3 text-lg font-bold">{discussion.title}</h5>
                            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-300">{discussion.content}</p>
                            <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
                              {discussion.replies.map(reply => <div key={reply.id} className="rounded-xl bg-[#080d19] p-3"><p className="text-xs font-semibold text-blue-300">{reply.author?.display_name || reply.author?.username || "Member"}</p><p className="mt-1 whitespace-pre-wrap text-sm text-gray-300">{reply.content}</p></div>)}
                              <div className="flex gap-2"><input value={replyDrafts[discussion.id] ?? ""} onChange={e => setReplyDrafts(old => ({...old,[discussion.id]:e.target.value.slice(0,5000)}))} maxLength={5000} placeholder="Write a reply..." className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#080d19] px-3 py-2 text-sm" /><button onClick={() => replyToDiscussion(discussion.id)} disabled={discussionSubmitting || !(replyDrafts[discussion.id] ?? "").trim()} className="rounded-lg border border-blue-500/40 px-3 py-2 text-sm text-blue-300 disabled:opacity-50">Reply</button></div>
                            </div>
                            <div className="mt-3 flex flex-wrap gap-3 text-xs">
                              {canModerate && <><button onClick={() => moderateDiscussion(discussion,"is_pinned")} className="text-blue-300">{discussion.is_pinned ? "Unpin" : "Pin"}</button><button onClick={() => moderateDiscussion(discussion,"is_announcement")} className="text-amber-300">{discussion.is_announcement ? "Remove announcement" : "Make announcement"}</button></>}
                              {(discussion.author_id === userId || canModerate) && <button onClick={() => deleteDiscussion(discussion.id)} className="text-red-300">Delete</button>}
                            </div>
                          </article>;
                        })}
                      </div>
                      <h4 className="mb-4 text-xl font-bold">Community posts</h4>
                      <div className="space-y-4">
                        {visiblePosts.map((post) => (
                          <article key={post.id} onMouseEnter={() => recordPostView(post.id)} onTouchStart={() => recordPostView(post.id)} className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">
                            <div className="flex items-center justify-between gap-3">
                              <button
                                onClick={() => post.author && openPublicProfile(post.author)}
                                className="text-left text-sm font-semibold hover:text-blue-300"
                              >
                                {post.author?.display_name || post.author?.username || "RAPTER user"}
                              </button>
                              <span className="text-xs text-gray-500">{formatDate(post.created_at)}</span>
                              {post.user_id === userId && (
                                <button onClick={() => deletePost(post.id)} className="text-xs text-red-400 hover:text-red-300">Delete</button>
                              )}
                            </div>
                            {post.content && <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-gray-200">{post.content}</p>}
                            {post.image_url && <img src={post.image_url} alt="Community post" className="mt-4 max-h-[500px] w-full rounded-xl object-contain" />}
                            {post.audio_url && <div className="mt-4 rounded-xl border border-blue-500/20 bg-blue-500/5 p-4"><p className="mb-2 text-sm font-semibold text-white">♫ {post.music_title || "Song"}{post.music_artist ? ` · ${post.music_artist}` : ""}</p><audio controls preload="none" src={post.audio_url} className="w-full" onPlay={() => recordPostView(post.id)} /></div>}
                            <div className="mt-4 flex gap-5 border-t border-white/10 pt-3 text-sm text-gray-400">
                              <button onClick={() => toggleLike(post.id)} disabled={liking.includes(post.id)} className="hover:text-white">
                                {liked.includes(post.id) ? "♥ Liked" : "♡ Like"} ({post.like_count ?? 0})
                              </button>
                              {post.user_id === userId && <span>◉ {post.view_count ?? 0} views</span>}
                              <button onClick={() => setOpenCommentsPostId(post.id)} className="hover:text-white">
                                ◯ {(post.comments ?? []).length} comments
                              </button>
                              <button type="button" onClick={() => setSharePostTargetId(post.id)} className="hover:text-blue-300">↗ Share</button>
                            </div>
                          </article>
                        ))}
                        {visiblePosts.length === 0 && (
                          <p className="rounded-2xl border border-white/10 bg-[#111a2b] p-8 text-center text-gray-400">
                            No posts here yet. Start the conversation!
                          </p>
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="mt-5 rounded-2xl border border-white/10 bg-[#111a2b] p-6 text-center text-sm text-gray-400">
                      Join this community to view its posts and take part in the conversation.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        <aside className="hidden space-y-5 xl:block">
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
              {communityMemberIds.length} communities joined.
            </p>
            {communities.filter((community) => communityMemberIds.includes(community.id)).slice(0, 5).map((community) => (
              <button
                key={community.id}
                onClick={() => {
                  setSelectedCommunity(community);
                  setSection("Communities");
                }}
                className="mt-3 block w-full truncate text-left text-sm text-gray-300 hover:text-blue-300"
              >
                ◈ {community.name}
              </button>
            ))}
            <button
              onClick={() => {
                setSelectedCommunity(null);
                setSection("Communities");
              }}
              className="mt-4 text-sm text-blue-400 hover:text-blue-300"
            >
              Explore communities →
            </button>
          </div>

          <div className="rounded-2xl border border-blue-500/20 bg-blue-500/5 p-5">
            <p className="font-bold text-blue-400">RAPTER Experiences</p>
            <p className="mt-2 text-sm leading-6 text-gray-400">
              Polls, challenges and collaborative stories are coming.
            </p>
          </div>
        </aside>
      </div>

      {selectedPostId && (() => {
        const expandedPost = posts.find(post => post.id === selectedPostId);
        if (!expandedPost) return null;
        return (
          <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedPostId(null); }}>
            <section role="dialog" aria-modal="true" aria-label="Expanded post" className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#111a2b] shadow-2xl">
              <header className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                <div className="min-w-0"><p className="truncate font-semibold text-white">{expandedPost.author?.display_name || "RAPTER user"}</p><p className="text-xs text-gray-500">{formatDate(expandedPost.created_at)}</p></div>
                <button type="button" onClick={() => setSelectedPostId(null)} aria-label="Close expanded post" className="rounded-lg px-3 py-1 text-2xl text-gray-400 hover:bg-white/10 hover:text-white">×</button>
              </header>
              <div className="overflow-y-auto p-5">
                {expandedPost.content && <p className="whitespace-pre-wrap text-base leading-7 text-gray-200">{expandedPost.content}</p>}
                {expandedPost.image_url && <img src={expandedPost.image_url} alt="Expanded post" className="mt-4 max-h-[65vh] w-full rounded-xl object-contain" />}
                {expandedPost.audio_url && <div className="mt-4 rounded-xl border border-blue-500/20 bg-blue-500/5 p-4"><p className="mb-2 font-semibold text-white">♫ {expandedPost.music_title || "Song"}{expandedPost.music_artist ? ` · ${expandedPost.music_artist}` : ""}</p><audio controls preload="none" src={expandedPost.audio_url} className="w-full" onPlay={() => recordPostView(expandedPost.id)} /></div>}
                <div className="mt-5 flex flex-wrap items-center gap-5 border-t border-white/10 pt-4 text-sm text-gray-400">
                  <span>♥ {expandedPost.like_count ?? 0} likes</span><span>◯ {(expandedPost.comments ?? []).length} comments</span>
                  {expandedPost.user_id === userId && <><span>◉ {expandedPost.view_count ?? 0} views</span><button type="button" onClick={() => pinPost(expandedPost.id)} className="rounded-lg px-3 py-2 text-blue-300 hover:bg-blue-500/10">{featuredPostId === expandedPost.id ? "📌 Unpin post" : "📌 Pin to profile"}</button></>}
                  <button type="button" onClick={() => { setSelectedPostId(null); setSharePostTargetId(expandedPost.id); }} className="rounded-lg px-3 py-2 hover:bg-white/10 hover:text-blue-300">↗ Share post</button>
                  <button type="button" onClick={() => { setSelectedPostId(null); setOpenCommentsPostId(expandedPost.id); }} className="ml-auto rounded-lg px-3 py-2 hover:bg-white/10 hover:text-white">View comments</button>
                </div>
              </div>
            </section>
          </div>
        );
      })()}
      {sharePostTargetId && (() => {
        const postToShare = posts.find(post => post.id === sharePostTargetId);
        if (!postToShare) return null;
        return (
          <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onMouseDown={event => { if (event.target === event.currentTarget && !sendingMessage) setSharePostTargetId(null); }}>
            <section role="dialog" aria-modal="true" aria-label="Share post" className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111a2b] p-5 shadow-2xl">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-lg font-bold">Share post</h3>
                <button type="button" onClick={() => setSharePostTargetId(null)} disabled={sendingMessage} className="rounded-lg px-3 py-1 text-2xl text-gray-400 hover:bg-white/10">×</button>
              </div>
              <div className="mt-4 rounded-xl border border-white/10 bg-[#080d19] p-3">
                <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm text-gray-200">{postToShare.content || "Photo or song post"}</p>
                {postToShare.image_url && <img src={postToShare.image_url} alt="Post preview" className="mt-3 max-h-36 w-full rounded-lg object-contain" />}
                {postToShare.audio_url && <p className="mt-2 text-xs text-blue-300">♫ {postToShare.music_title || "Song"}</p>}
              </div>
              <button type="button" onClick={()=>setShowMuseumShareOptions(value=>!value)} className="mt-5 flex w-full items-center justify-between rounded-xl border border-amber-200/20 bg-amber-100/5 p-3 text-left text-sm font-semibold text-amber-100 hover:bg-amber-100/10"><span>◇ Add to a museum</span><span>{showMuseumShareOptions?"−":"＋"}</span></button>
               {showMuseumShareOptions&&<div className="mt-2 space-y-2">{museums.filter(museum=>museum.owner_id===userId).length===0?<p className="rounded-lg bg-[#080d19] p-3 text-xs text-gray-400">Create a Digital Museum first to share posts there.</p>:museums.filter(museum=>museum.owner_id===userId).map(museum=>{const count=museumItems.filter(item=>item.museum_id===museum.id).length;const full=count>=16;return <button key={museum.id} type="button" disabled={full||sharingToMuseum} onClick={()=>void sharePostToMuseum(postToShare.id,museum.id)} className="flex w-full items-center justify-between rounded-xl border border-white/10 p-3 text-left text-sm hover:bg-white/5 disabled:opacity-40"><span>{museum.title}</span><span className="text-xs text-amber-200/70">{full?"Full · 16/16":sharingToMuseum?"Adding…":`${count}/16 · Add`}</span></button>;})}</div>}
               <p className="mb-2 mt-5 text-sm font-semibold text-gray-300">Send to a conversation</p>
              <div className="max-h-64 space-y-2 overflow-y-auto">
                {conversations.length === 0 ? <p className="rounded-lg bg-[#080d19] p-4 text-sm text-gray-400">No conversations yet. Start a chat before sharing a post.</p> :
                  conversations.map(chat => <button key={chat.id} type="button" disabled={sendingMessage} onClick={() => void sharePostInMessage(postToShare.id, chat.id)} className="flex w-full items-center gap-3 rounded-xl border border-white/10 p-3 text-left hover:bg-white/5 disabled:opacity-50">
                    {chat.otherProfile?.avatar_url ? <img src={chat.otherProfile.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" /> : <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-600/20 text-blue-300">R</span>}
                    <span className="min-w-0 truncate text-sm font-medium">{chat.otherProfile?.display_name || chat.otherProfile?.username || "RAPTER user"}</span>
                    <span className="ml-auto text-xs text-blue-300">{sendingMessage ? "Sending…" : "Send"}</span>
                  </button>)}
              </div>
            </section>
          </div>
        );
      })()}
      {expandedMuseumExhibit && (() => {
        const galleryItems = museumItems.filter(item => item.museum_id === expandedMuseumExhibit.museumId);
        const activeItem = galleryItems[expandedMuseumExhibit.index];
        const linkedPost = activeItem?.content_type === "post" ? posts.find(post => post.id === activeItem.post_id) : undefined;
        if (!activeItem) return null;
        const moveExhibit = (direction: -1 | 1) => setExpandedMuseumExhibit(current => current ? { ...current, index: (current.index + direction + galleryItems.length) % galleryItems.length } : null);
        return <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/90 p-3 backdrop-blur-md" onMouseDown={event=>{if(event.target===event.currentTarget)setExpandedMuseumExhibit(null);}}>
          <section role="dialog" aria-modal="true" aria-label={`Exhibit ${activeItem.title}`} className="relative flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-amber-200/25 bg-[#17120d] shadow-2xl">
            <header className="flex items-center justify-between gap-3 border-b border-amber-100/10 px-4 py-3 sm:px-6"><div className="min-w-0"><p className="museum-kicker">DIGITAL MUSEUM · EXHIBIT {String(expandedMuseumExhibit.index+1).padStart(2,"0")} / {galleryItems.length}</p><h3 className="truncate font-serif text-xl text-amber-50">{activeItem.title}</h3></div><button type="button" onClick={()=>setExpandedMuseumExhibit(null)} aria-label="Close exhibit" className="rounded-lg px-3 py-1 text-2xl text-amber-100/70 hover:bg-white/10">×</button></header>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4 sm:p-8">
              {activeItem.content_type==="post" ? <div className="w-full max-w-3xl space-y-4">{linkedPost?.image_url&&<img src={linkedPost.image_url} alt={activeItem.title} className="max-h-[65vh] w-full rounded-lg object-contain"/>}{linkedPost?.content&&<p className="whitespace-pre-wrap text-base leading-7 text-amber-50">{linkedPost.content}</p>}{linkedPost?.audio_url&&<audio controls src={linkedPost.audio_url} className="w-full"/>}{!linkedPost&&<p className="text-amber-100/60">This linked post is no longer available.</p>}</div> : activeItem.content_type==="music" ? <div className="w-full max-w-2xl text-center"><div className="museum-music-disc mx-auto">♫</div><p className="my-5 font-serif text-2xl text-amber-50">{activeItem.title}</p>{(activeItem.media_display_url||activeItem.media_url)&&<audio controls src={activeItem.media_display_url||activeItem.media_url||""} className="w-full"/>}</div> : <img src={activeItem.media_display_url||activeItem.media_url||activeItem.image_url||""} alt={activeItem.title} className="max-h-[75vh] max-w-full rounded-md object-contain shadow-2xl"/>}
            </div>
            <footer className="flex items-center justify-between gap-3 border-t border-amber-100/10 px-4 py-3 sm:px-6"><button type="button" onClick={()=>moveExhibit(-1)} disabled={galleryItems.length<2} aria-label="Previous exhibit" className="museum-viewer-arrow">← <span className="hidden sm:inline">Previous</span></button><p className="min-w-0 flex-1 truncate text-center text-xs text-amber-100/55">{activeItem.description||activeItem.content_type.toUpperCase()}</p><button type="button" onClick={()=>moveExhibit(1)} disabled={galleryItems.length<2} aria-label="Next exhibit" className="museum-viewer-arrow"><span className="hidden sm:inline">Next</span> →</button></footer>
          </section>
        </div>;
      })()}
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
      <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-50 hidden border-t border-white/10 bg-[#0b1020]/95 px-1 pb-[max(.4rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-xl max-[639px]:grid grid-cols-5">
        {[
          { label: "Home", icon: "⌂", target: "Home" },
          { label: "Search", icon: "⌕", target: "Search Users" },
          { label: "Communities", icon: "◇", target: "Communities" },
          { label: "Messages", icon: "✉", target: "Messages" },
          { label: "Profile", icon: "◉", target: "Profile" },
        ].map((item) => (
          <button key={item.target} type="button" onClick={() => { setMessage(""); setSection(item.target); setMobileMenuOpen(false); }} className={"flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-[10px] font-medium " + (section === item.target ? "text-blue-300" : "text-gray-400")}>
            <span className="text-xl leading-6">{item.icon}</span><span className="truncate">{item.label}</span>
          </button>
        ))}
      </nav>

      {fanListTitle && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4"
          onClick={() => {
            setFanListTitle("");
            setFanList([]);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label={fanListTitle}
            onClick={(event) => event.stopPropagation()}
            className="flex max-h-[80vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#111a2b] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 p-5">
              <h3 className="text-xl font-bold">{fanListTitle}</h3>
              <button
                type="button"
                onClick={() => {
                  setFanListTitle("");
                  setFanList([]);
                }}
                aria-label="Close list"
                className="rounded-lg px-3 py-1 text-xl text-gray-400 hover:bg-white/10 hover:text-white"
              >
                ×
              </button>
            </div>
            <div className="overflow-y-auto p-3">
              {fanListLoading ? (
                <p className="p-8 text-center text-sm text-gray-400">Loading...</p>
              ) : fanList.length === 0 ? (
                <p className="p-8 text-center text-sm text-gray-400">No {fanListTitle.toLowerCase()} yet.</p>
              ) : (
                <div className="space-y-2">
                  {fanList.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => {
                        setFanListTitle("");
                        setFanList([]);
                        openPublicProfile(person);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl p-3 text-left hover:bg-white/5"
                    >
                      {person.avatar_url ? (
                        <img src={person.avatar_url} alt="" className="h-11 w-11 rounded-full object-cover" />
                      ) : (
                        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-600/20 font-bold text-blue-300">
                          {(person.display_name || person.username || "R").charAt(0).toUpperCase()}
                        </div>
                      )}
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-white">
                          {person.display_name || "RAPTER user"}
                        </span>
                        <span className="block truncate text-xs text-gray-400">
                          {person.username ? `@${person.username}` : "RAPTER member"}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
