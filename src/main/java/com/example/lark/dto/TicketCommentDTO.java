package com.example.lark.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

/** 工单评论入参 */
@Data
public class TicketCommentDTO {

    @NotBlank(message = "评论内容不能为空")
    @Size(max = 500, message = "评论最多 500 个字")
    private String content;
}
