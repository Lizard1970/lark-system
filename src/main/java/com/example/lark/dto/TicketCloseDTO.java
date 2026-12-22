package com.example.lark.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

/** 关闭请求体：POST /ticket/{id}/close */
@Data
public class TicketCloseDTO {

    @NotBlank(message = "请填写处理结果 / 关闭说明")
    private String remark;
}
