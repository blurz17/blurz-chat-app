# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import uuid
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel


class MediaUploadResponse(BaseModel):
    id: uuid.UUID
    message_id: uuid.UUID
    chat_id: uuid.UUID
    sender_id: uuid.UUID
    content: Optional[str] = None
    msg_type: str
    status: str = "sent"
    file_url: str
    file_name: Optional[str] = None
    file_key: Optional[str] = None
    file_size: Optional[int] = None
    file_mime: Optional[str] = None
    thumbnail_url: Optional[str] = None
    audio_duration_ms: Optional[int] = None
    waveform: Optional[List[float]] = None
    reply_to_id: Optional[uuid.UUID] = None
    sent_at: datetime


class ProfilePictureResponse(BaseModel):
    message: str
    profile_url: str


MAX_IMAGE_SIZE = 10 * 1024 * 1024       # 10 MB
MAX_VIDEO_SIZE = 50 * 1024 * 1024       # 50 MB
MAX_AUDIO_SIZE = 20 * 1024 * 1024       # 20 MB
MAX_DOCUMENT_SIZE = 25 * 1024 * 1024    # 25 MB
MAX_FILE_SIZE = 25 * 1024 * 1024        # 25 MB
MAX_PROFILE_SIZE = 5 * 1024 * 1024      # 5 MB

MIME_TYPE_MAP = {
    "image": "image",
    "video": "video",
    "audio": "audio",
}

DOCUMENT_MIMES = {
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "text/plain",
}


def get_msg_type(content_type: str) -> str:
    major = (content_type or "").split("/")[0]
    if major in MIME_TYPE_MAP:
        return MIME_TYPE_MAP[major]
    if content_type in DOCUMENT_MIMES:
        return "document"
    return "file"


def get_max_size(msg_type: str) -> int:
    return {
        "image": MAX_IMAGE_SIZE,
        "video": MAX_VIDEO_SIZE,
        "audio": MAX_AUDIO_SIZE,
        "document": MAX_DOCUMENT_SIZE,
        "file": MAX_FILE_SIZE,
    }.get(msg_type, MAX_FILE_SIZE)


VALID_CATEGORIES = {"image", "video", "audio", "document", "file", "profile"}


class SignUploadRequest(BaseModel):
    category: str


class SignUploadResponse(BaseModel):
    timestamp: int
    signature: str
    cloud_name: str
    api_key: str
    folder: str
    resource_type: str
    transformation: Optional[str] = None


class ConfirmChatUploadRequest(BaseModel):
    chat_id: uuid.UUID
    secure_url: str
    public_id: str
    resource_type: str
    original_filename: str
    file_size: int
    file_mime: str
    caption: Optional[str] = None
    reply_to_id: Optional[uuid.UUID] = None
    audio_duration_ms: Optional[int] = None
    waveform: Optional[List[float]] = None
    client_temp_id: Optional[str] = None


class ConfirmProfileUploadRequest(BaseModel):
    secure_url: str
    public_id: str
