import bcrypt from "bcryptjs";
import { v2 as cloudinary } from "cloudinary";

import User from "../models/user.model.js";
import Notification from "../models/notification.model.js";


export const getUserProfile = async (req, res) => {
    const  username  = req.params.username;

    try {
        const user = await User.findOne({ username }).select("-password");

        if (!user) {
            return res.status(404).json({ error: "User not found." });
        }

        res.status(200).json(user);
    } catch (error) {
        console.log("Error in getUserProfile: ", error.message);
        res.status(500).json({ error: error.message });
    }
};

export const followUnfollowUser = async (req, res) => {
    try {
        const { id } = req.params;
        const userToModify = await User.findById(id);
        const currentUser = await User.findById(req.user._id);

        if (id === req.user._id.toString()) {
            return res.status(400).json({ error: "You cannot follow/unfollow yourself." });
        }

        if (!userToModify || !currentUser) {
            return res.status(404).json({ error: "User not found." });
        }

        const isFollowing = currentUser.following.includes(id);

        if (isFollowing) {
            //Unfollow the user
            await User.findByIdAndUpdate(id, {
                $pull: { followers: currentUser._id }
            });
            await User.findByIdAndUpdate(currentUser._id, {
                $pull: { following: id }
            });
            res.status(200).json({ message: "User unfollowed successfully." });
        } else {
            //Follow the user
            await User.findByIdAndUpdate(id, {
                $push: { followers: currentUser._id }
            });
            await User.findByIdAndUpdate(currentUser._id, {
                $push: { following: id }
            });

            const newNotification = new Notification({
                from: currentUser._id,
                to: userToModify._id,
                type: "follow"
            });

            await newNotification.save();

            res.status(200).json({ message: "User followed successfully." });
        }
    } catch (error) {
        console.log("Error in followUnfollowUser: ", error.message);
        res.status(500).json({ error: error.message });
    }
};

export const getSuggestedUsers = async (req, res) => {
    try {
        const currentUserId = req.user._id;

        const usersFollowedByMe = await User.findById(currentUserId).select("following");

        const suggestedUsers = await User.aggregate([
            {
                $match: {
                    _id: { $ne: currentUserId, $nin: usersFollowedByMe.following }
                }
            },
            { $sample: {size: 4} },
            { $project: { password: 0 } } 
        ]);

        res.status(200).json(suggestedUsers);
    } catch (error) {
        console.log("Error in getSuggestedUsers: ", error.message);
        res.status(500).json({ error: error.message });
    }
}

export const updateUserProfile = async (req, res) => {
    const { username, fullName, currentPassword, newPassword, email, bio, link } = req.body;
    let { profileImg, coverImg } = req.body;

    const userId = req.user._id;

    try {
        let user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ error: "User not found." });
        }

        if ((!newPassword && currentPassword) || (!currentPassword && newPassword)) {
            return res.status(400).json({ error: "Please provide both current and new passwords to update password." });
        }

        if (currentPassword && newPassword) {
            const isMatch = await bcrypt.compare(currentPassword, user.password);
            if (!isMatch) {
                return res.status(400).json({ error: "Current password is incorrect." });
            }
            if (newPassword.length < 6) {
                return res.status(400).json({ error: "New password must be at least 6 characters long." });
            }

            const salt = await bcrypt.genSalt(10);
            user.password = await bcrypt.hash(newPassword, salt);
        }

        if (email) {
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(email)) {
                return res.status(400).json({ error: "Invalid email format." });
            }
            user.email = email;
        }

        if (profileImg) {
            if (user.profileImg) {
                await cloudinary.uploader.destroy(user.profileImg.split("/").pop().split(".")[0]);
            }
            const uploadedResponse = await cloudinary.uploader.upload(profileImg);
            profileImg = uploadedResponse.secure_url;
        }

        if (coverImg) {
            if (user.coverImg) {
                await cloudinary.uploader.destroy(user.coverImg.split("/").pop().split(".")[0]);
            }
            const uploadedResponse = await cloudinary.uploader.upload(coverImg);
            coverImg = uploadedResponse.secure_url;
        }

        user.fullName = fullName || user.fullName;
        user.username = username || user.username;
        user.email = email || user.email;
        user.bio = bio || user.bio;
        user.link = link || user.link;
        user.profileImg = profileImg || user.profileImg;
        user.coverImg = coverImg || user.coverImg;

        user = await user.save();

        const userWithoutPassword = await User.findById(user._id).select("-password");
        res.status(200).json(userWithoutPassword);
    } catch (error) {
        console.log("Error in updateUserProfile: ", error.message);
        res.status(500).json({ error: error.message });
    }
}